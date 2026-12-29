import { setTimeout as sleep } from "node:timers/promises"
import type {
  GatewayCommand,
  GatewayConnectOptions,
  GatewayEvent,
  GatewayHandlers,
  GatewaySession,
} from "@glyria/core"
import { GatewayFatalError } from "@glyria/core"
import { type SocketClient, SocketError } from "@glyria/socket"
import type { SocketGatewayOptions } from "./socketGateway.js"

const firstDelay = 250
const maxDelay = 30_000
const presenceUpdate = 3

interface Fatal {
  closeCode: number
  shardId: number
}

interface Attachment {
  client: SocketClient
  session: GatewaySession
}

/** Keeps the bot attached to its session, from connect() to the end, through several sockets. */
export class GatewayLink {
  readonly #socket: SocketGatewayOptions
  readonly #handlers: GatewayHandlers
  readonly #stop = new AbortController()
  #options: GatewayConnectOptions
  /** Socket in use, even before the session is ready. `undefined` while it is lost. */
  #client: SocketClient | undefined
  /** Settles once the bot is attached. Replaced after each loss. */
  #attached: Promise<Attachment> | undefined

  constructor(
    socket: SocketGatewayOptions,
    options: GatewayConnectOptions,
    handlers: GatewayHandlers,
  ) {
    this.#socket = socket
    this.#options = options
    this.#handlers = handlers
  }

  get ended(): boolean {
    return this.#stop.signal.aborted
  }

  async start(): Promise<GatewaySession> {
    this.#attached = this.#attach()
    try {
      return (await this.#attached).session
    } catch (error) {
      this.#stop.abort()
      throw error
    }
  }

  async send(shardId: number, command: GatewayCommand): Promise<void> {
    for (;;) {
      const { client } = await this.#attached!
      try {
        await client.request("gateway.send", { shardId, command })
        break
      } catch (error) {
        // Sending a command twice is harmless, so it goes through the next socket.
        if (this.ended || !isLost(error)) throw error
      }
    }
    if (command.op === presenceUpdate) {
      this.#options = { ...this.#options, presence: command.d }
    }
  }

  /**
   * Stops the link after a last request.
   * @returns `false` when the socket was lost, so the request could not be sent
   */
  async end(method: string): Promise<boolean> {
    this.#stop.abort()
    const client = this.#client
    if (!client) return false
    return ignoreLostSocket(() => client.request(method)).finally(() => client.close())
  }

  async #attach(): Promise<Attachment> {
    let attached = false
    const client = await this.#socket.open({
      onEvent: (name, data) => this.#receive(name, data),
      onClose: () => {
        this.#client = undefined
        if (attached && !this.ended) this.#restore()
      },
    })
    if (this.ended) {
      client.close()
      throw cancelled()
    }
    this.#client = client
    try {
      const { result } = await client.request("gateway.connect", this.#options)
      const { dropped, ...session } = result as GatewaySession & { dropped: number }
      attached = true
      if (dropped > 0) this.#socket.onDropped?.(dropped)
      return { client, session }
    } catch (error) {
      // end() still needs the socket for its own request.
      if (this.ended) throw cancelled()
      this.#client = undefined
      client.close()
      throw error instanceof SocketError && error.code === "gateway_fatal"
        ? toFatalError(error.data)
        : error
    }
  }

  #restore(): void {
    this.#attached = this.#retry()
    // Only the commands that wait for it need the failure.
    this.#attached.catch(() => undefined)
  }

  async #retry(): Promise<Attachment> {
    for (let failures = 0; ; failures++) {
      const delay = Math.min(maxDelay, firstDelay * 2 ** failures) * (0.5 + Math.random() / 2)
      await sleep(delay, undefined, { signal: this.#stop.signal }).catch(() => undefined)
      if (this.ended) throw cancelled()
      try {
        return await this.#attach()
      } catch (error) {
        if (error instanceof GatewayFatalError) this.#fail(error)
        if (this.ended) throw error
        if (failures === 0) this.#warn(error)
      }
    }
  }

  #warn(error: unknown): void {
    const reason = error instanceof Error ? error.message : String(error)
    this.#handlers.warning?.(
      `The bot lost its local connection with the gateway. Glyria keeps trying to restore it. Last error: ${reason}`,
    )
  }

  #receive(name: string, data: unknown): void {
    if (this.ended) return
    if (name === "gateway.event") this.#handlers.event(data as GatewayEvent)
    else if (name === "gateway.fatal") this.#fail(toFatalError(data))
    else if (name === "gateway.warning") {
      this.#handlers.warning?.((data as { message: string }).message)
    }
  }

  #fail(error: GatewayFatalError): void {
    this.#stop.abort()
    this.#client?.close()
    this.#handlers.fatal(error)
  }
}

/** Runs a last request. A lost socket is not a failure then: returns `false`. */
export const ignoreLostSocket = async (request: () => Promise<unknown>): Promise<boolean> => {
  try {
    await request()
    return true
  } catch (error) {
    if (isLost(error)) return false
    throw error
  }
}

const isLost = (error: unknown): boolean =>
  error instanceof SocketError && (error.code === "closed" || error.code === "unreachable")

const toFatalError = (data: unknown): GatewayFatalError => {
  const { closeCode, shardId } = data as Fatal
  return new GatewayFatalError(closeCode, shardId)
}

const cancelled = (): Error =>
  new Error("The gateway was detached or disconnected before it was ready.")
