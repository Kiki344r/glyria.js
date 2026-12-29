import type {
  Gateway,
  GatewayCommand,
  GatewayConnectOptions,
  GatewayHandlers,
  GatewaySession,
} from "@glyria/core"
import type { OpenSocket } from "@glyria/socket"
import { GatewayLink, ignoreLostSocket } from "./gatewayLink.js"

/** Options of {@link SocketGateway}. */
export interface SocketGatewayOptions {
  /** Opens the local connection, such as `GlyriaProcess.open`. */
  open: OpenSocket
  /**
   * Some events were lost while the bot was away, because it stayed away too long.
   * @param count - Number of events lost
   */
  onDropped?(count: number): void
}

/**
 * Connects the bot to Discord through the Glyria process of the project. The connection to Discord
 * stays open while the bot restarts. When the link with the process is lost, it comes back by itself.
 * @example
 * import { SocketGateway } from "@glyria/gateway"
 * import { GlyriaProcess } from "@glyria/socket"
 *
 * const { open } = new GlyriaProcess({ directory: ".glyria" })
 * const gateway = new SocketGateway({ open })
 * const { user } = await gateway.connect(
 *   { token: process.env["DISCORD_TOKEN"]!, intents: 1 },
 *   {
 *     event: ({ name, data }) => console.log(name, data),
 *     fatal: (error) => console.error(error.message),
 *     warning: (message) => console.warn(message),
 *   },
 * )
 */
export class SocketGateway implements Gateway {
  readonly #options: SocketGatewayOptions
  #link: GatewayLink | undefined
  /** Whether a session may still be open without this bot. */
  #detached = false

  constructor(options: SocketGatewayOptions) {
    this.#options = options
  }

  async connect(
    options: GatewayConnectOptions,
    handlers: GatewayHandlers,
  ): Promise<GatewaySession> {
    if (this.#activeLink()) {
      throw new Error("The gateway is already connected. Call detach() first.")
    }
    this.#detached = false
    this.#link = new GatewayLink(this.#options, options, handlers)
    return this.#link.start()
  }

  async send(shardId: number, command: GatewayCommand): Promise<void> {
    const link = this.#activeLink()
    if (!link) throw new Error("The gateway is not connected. Call connect() first.")
    await link.send(shardId, command)
  }

  async detach(): Promise<void> {
    const link = this.#activeLink()
    if (!link) return
    this.#detached = true
    await link.end("gateway.detach")
  }

  async disconnect(): Promise<void> {
    const link = this.#activeLink()
    const ended = link ? await link.end("gateway.disconnect") : !this.#detached
    this.#detached = false
    if (ended) return
    await ignoreLostSocket(async () => {
      const client = await this.#options.open()
      await client.request("gateway.disconnect").finally(() => client.close())
    })
  }

  #activeLink(): GatewayLink | undefined {
    return this.#link?.ended ? undefined : this.#link
  }
}
