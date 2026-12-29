import { connect, type Socket } from "node:net"
import { encodeFrame, type Frame, FrameKind, FrameReader, protocolVersion } from "./frame.js"
import { answerServer, createNonce, type Hello } from "./proof.js"
import { SocketError } from "./socketError.js"

/** Options of {@link SocketClient.connect}. */
export interface SocketClientOptions {
  /**
   * Key shared with the server, which must prove that it knows it before anything is sent to it.
   * `GlyriaProcess.open` sets it. Without it, the server is not checked.
   */
  key?: Uint8Array
  /** Receives the events, in order. */
  onEvent?: (name: string, data: unknown) => void
  /** The connection was lost. Not called after {@link SocketClient.close}. */
  onClose?: (error: SocketError) => void
}

/** Options of {@link SocketClient.request}. */
export interface SocketRequestOptions {
  /** Files, sent one after the other. */
  binary?: readonly Uint8Array[]
  /** Cancels the request on both sides. */
  signal?: AbortSignal
}

/** Answer to a request. */
export interface SocketResponse {
  /** `undefined` when there is no result. */
  readonly result: unknown
  /** Empty when the answer has no binary data. */
  readonly binary: Uint8Array
}

/**
 * Opens a connection with the Go side, and starts it if needed. The gateway and REST clients call
 * it again when their connection is lost.
 */
export type OpenSocket = (options?: SocketClientOptions) => Promise<SocketClient>

interface PendingRequest {
  resolve(response: SocketResponse): void
  reject(reason: unknown): void
}

interface ErrorBody {
  code: string
  message: string
  data?: unknown
}

const connectTimeout = 5_000
const maxRequestId = 0xffff_ffff

/** Talks to the Go side through a Unix socket, or a named pipe on Windows. */
export class SocketClient {
  /** Version of Glyria.js on the Go side. */
  serverVersion = ""
  readonly #socket: Socket
  readonly #path: string
  readonly #options: SocketClientOptions
  readonly #reader = new FrameReader()
  readonly #pending = new Map<number, PendingRequest>()
  #lastId = 0
  #closed: SocketError | undefined
  #onReady: (() => void) | undefined
  #failure: Error | undefined
  /** Protocol of the Go side, when it is not ours. */
  #otherProtocol: number | undefined
  /** Sent to the server, which has to prove that it knows the key. */
  readonly #nonce: string | undefined

  private constructor(path: string, options: SocketClientOptions) {
    this.#socket = connect(path)
    this.#path = path
    this.#options = options
    this.#nonce = options.key && createNonce()
  }

  /**
   * Connects to the Go side.
   * @param path - Path of the Unix socket or of the named pipe
   */
  static async connect(path: string, options: SocketClientOptions = {}): Promise<SocketClient> {
    const client = new SocketClient(path, options)
    await client.#open()
    return client
  }

  /** Sends a request. Requests are received in the order of the calls. */
  request(
    method: string,
    params?: unknown,
    options: SocketRequestOptions = {},
  ): Promise<SocketResponse> {
    const { signal, binary } = options
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted()
      if (this.#closed) throw this.#closed
      const id = this.#nextId()
      const frame = encodeFrame(FrameKind.Request, id, { method, params }, binary)
      const abort = (): void => {
        this.#pending.delete(id)
        this.#write(encodeFrame(FrameKind.Cancel, id))
        reject(signal?.reason)
      }
      const stopListening = (): void => signal?.removeEventListener("abort", abort)
      signal?.addEventListener("abort", abort, { once: true })
      this.#pending.set(id, {
        resolve: (response) => (stopListening(), resolve(response)),
        reject: (reason) => (stopListening(), reject(reason)),
      })
      this.#write(frame)
    })
  }

  /** Closes the connection. Requests still waiting are rejected. */
  close(): void {
    if (this.#closed) return
    this.#end(new SocketError("closed", "The connection was closed by the bot."))
    this.#socket.end()
  }

  #open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const fail = (reason: string, cause?: unknown): void => {
        clearTimeout(timer)
        this.#socket.destroy()
        const protocol = this.#otherProtocol
        if (cause instanceof SocketError) return reject(cause)
        reject(
          new SocketError(
            "unreachable",
            `Cannot reach Glyria at ${this.#path}: ${reason}`,
            protocol === undefined ? undefined : { protocol },
            { cause },
          ),
        )
      }
      const timer = setTimeout(() => fail("no answer."), connectTimeout)
      this.#onReady = () => {
        clearTimeout(timer)
        resolve()
      }
      this.#socket.on("error", (error) => (this.#failure = error))
      this.#socket.on("data", (chunk: Buffer) => this.#receive(chunk))
      this.#socket.on("close", () => {
        if (this.#onReady) return fail(this.#failure?.message ?? "it closed.", this.#failure)
        if (this.#closed) return
        const detail = this.#failure ? ` ${this.#failure.message}` : ""
        const error = new SocketError("closed", `The connection with Glyria was lost.${detail}`)
        this.#end(error)
        this.#options.onClose?.(error)
      })
      const hello: Hello = { protocol: protocolVersion }
      if (this.#nonce) hello.nonce = this.#nonce
      this.#write(encodeFrame(FrameKind.Hello, 0, hello))
    })
  }

  #receive(chunk: Buffer): void {
    this.#reader.push(chunk)
    while (!this.#closed) {
      let frame: Frame | undefined
      try {
        frame = this.#reader.next()
        if (frame && this.#onReady) this.#greet(frame)
      } catch (error) {
        // Nothing after a broken frame can be read.
        this.#socket.destroy(error as Error)
        return
      }
      if (!frame) return
      this.#handle(frame)
    }
  }

  #greet(frame: Frame): void {
    if (frame.kind !== FrameKind.Hello) throw new Error("Unexpected answer.")
    const hello = frame.json as Hello & { protocol: number }
    const { key } = this.#options
    // Checked first: nothing the server says matters before.
    const answer = key && answerServer(key, this.#path, this.#nonce!, hello)
    const { protocol, version } = hello
    if (protocol !== protocolVersion) {
      this.#otherProtocol = protocol
      throw new Error(
        `it uses protocol ${protocol}, but this version of Glyria.js needs ${protocolVersion}. Stop the running Glyria process and start the bot again.`,
      )
    }
    if (answer) this.#write(encodeFrame(FrameKind.Hello, 0, answer))
    this.serverVersion = version ?? ""
    this.#onReady?.()
    this.#onReady = undefined
  }

  #handle({ kind, id, json, binary }: Frame): void {
    if (kind === FrameKind.Event) {
      const { name, data } = json as { name: string; data: unknown }
      this.#options.onEvent?.(name, data)
      return
    }
    // A request cancelled a moment ago can still get its answer: ignore it.
    const pending = this.#pending.get(id)
    if (!pending) return
    this.#pending.delete(id)
    if (kind === FrameKind.Response) return pending.resolve({ result: json, binary })
    const { code, message, data } = json as ErrorBody
    pending.reject(new SocketError(code, message, data))
  }

  #end(error: SocketError): void {
    this.#closed = error
    for (const { reject } of this.#pending.values()) reject(error)
    this.#pending.clear()
  }

  #write(parts: readonly Uint8Array[]): void {
    if (this.#closed) return
    this.#socket.cork()
    for (const part of parts) this.#socket.write(part)
    this.#socket.uncork()
  }

  #nextId(): number {
    do this.#lastId = this.#lastId === maxRequestId ? 1 : this.#lastId + 1
    while (this.#pending.has(this.#lastId))
    return this.#lastId
  }
}
