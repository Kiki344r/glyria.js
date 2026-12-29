import { type Rest, RestError, type RestRequest } from "@glyria/core"
import { type OpenSocket, type SocketClient, SocketError } from "@glyria/socket"

/** Options of {@link SocketRest}. */
export interface SocketRestOptions {
  /** Opens a connection with the local Glyria process. */
  open: OpenSocket
  /** Bot token, without the `Bot` prefix. */
  token: string
  /**
   * Requests per second allowed by Discord for the whole bot.
   * @defaultValue 50
   */
  globalLimit?: number
  /**
   * Called when Discord is about to block the IP address of the bot because too many requests were
   * refused, and when it did.
   */
  onWarning?: (message: string) => void
}

/** Body of a `rest_refused` failure. */
interface Refusal {
  status: number
  body?: unknown
}

/**
 * Calls the Discord API through the local Glyria process, which handles authentication and rate
 * limits. The connection opens with the first request, and again after a loss.
 * @example
 * import { GlyriaProcess } from "@glyria/socket"
 * import { SocketRest } from "@glyria/rest"
 *
 * const { open } = new GlyriaProcess({ directory: process.cwd() })
 * const rest = new SocketRest({ open, token: process.env.DISCORD_TOKEN! })
 * const user = await rest.request({ method: "GET", path: "/users/@me" })
 * rest.close()
 */
export class SocketRest implements Rest {
  readonly #options: SocketRestOptions
  /** Ready to use right away. */
  #current: SocketClient | undefined
  #connecting: Promise<SocketClient> | undefined
  #closed = false

  constructor(options: SocketRestOptions) {
    this.#options = options
  }

  async request<Result = unknown>(request: RestRequest): Promise<Result> {
    request.signal?.throwIfAborted()
    if (this.#closed)
      throw new Error("This REST client is closed. Create a new one to send requests.")
    // Without a wait, the body is written before the caller can change it. This also keeps the
    // order of the requests.
    if (this.#current) return this.#send<Result>(this.#current, request)

    const { signal } = request
    const later = { ...request, body: snapshot(request.body), query: snapshot(request.query) }
    return new Promise<Result>((resolve, reject) => {
      const abort = (): void => reject(signal?.reason)
      signal?.addEventListener("abort", abort, { once: true })
      this.#sendWhenConnected<Result>(later as RestRequest)
        .then(resolve, reject)
        .finally(() => signal?.removeEventListener("abort", abort))
    })
  }

  /** Closes the connection. Requests still waiting are rejected. */
  close(): void {
    this.#closed = true
    this.#current?.close()
    this.#current = undefined
  }

  async #sendWhenConnected<Result>(request: RestRequest): Promise<Result> {
    const client = await (this.#connecting ??= this.#connect())
    // Set here and not in #connect: the requests that waited are sent before any new one.
    if (!this.#closed) this.#current = client
    this.#connecting = undefined
    request.signal?.throwIfAborted()
    return this.#send<Result>(client, request)
  }

  async #connect(): Promise<SocketClient> {
    try {
      // The process can stop at the moment the bot reaches it. No request was sent yet, so it is
      // safe to try once more.
      return await this.#open().catch((error: unknown) => {
        if (error instanceof SocketError && error.code === "closed") return this.#open()
        throw error
      })
    } catch (error) {
      this.#connecting = undefined
      throw toPublicError(error, "Cannot connect to Discord")
    }
  }

  async #open(): Promise<SocketClient> {
    const { open, token, globalLimit, onWarning } = this.#options
    const client = await open({
      onEvent: (name, data) => {
        if (name === "rest.warning") onWarning?.((data as { message: string }).message)
      },
      // There is never more than one connection.
      onClose: () => void (this.#current = undefined),
    })
    try {
      await client.request("rest.connect", { token, globalLimit })
    } catch (error) {
      client.close()
      throw error
    }
    if (this.#closed) client.close()
    return client
  }

  async #send<Result>(client: SocketClient, request: RestRequest): Promise<Result> {
    const { method, path, query, body, files, reason, signal } = request
    const params = {
      method,
      path,
      query,
      body,
      reason,
      files: files?.map(({ name, contentType, field, data }) => ({
        name,
        contentType,
        field,
        size: data.byteLength,
      })),
    }
    try {
      const { result, binary } = await client.request("rest.request", params, {
        ...(files && { binary: files.map(({ data }) => data) }),
        ...(signal && { signal }),
      })
      return (result === undefined && binary.length > 0 ? binary : result) as Result
    } catch (error) {
      if (error instanceof SocketError && error.code === "rest_refused") {
        const { status, body } = error.data as Refusal
        throw new RestError({ method, path, status, body })
      }
      if (error instanceof SocketError && error.code === "closed") {
        // It may have been sent: only the caller knows whether repeating it is safe.
        throw new Error(
          this.#closed
            ? "The REST client was closed before the answer of Discord."
            : "The connection with Glyria was lost before the answer of Discord. The request may have succeeded: check before sending it again.",
          { cause: error },
        )
      }
      throw toPublicError(error, `${method} request failed`)
    }
  }
}

/** Copies a value the way it will be sent. */
const snapshot = <Value>(value: Value): Value =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as Value)

/** Hides the socket from the developer. Other errors, such as the reason of a signal, are kept. */
const toPublicError = (error: unknown, context: string): unknown =>
  error instanceof SocketError ? new Error(`${context}: ${error.message}`, { cause: error }) : error
