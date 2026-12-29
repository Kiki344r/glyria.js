import { setImmediate as nextTurn } from "node:timers/promises"
import type {
  Gateway,
  GatewayCommand,
  GatewayConnectOptions,
  GatewayEvent,
  GatewayHandlers,
  GatewaySession,
} from "@glyria/core"
import { GatewayFatalError } from "@glyria/core"
import { copyThroughJson } from "../copy.js"

/** Discord invalidates an interaction that got no response within 3 seconds. */
const interactionLifetime = 3_000

/** Options of {@link FakeGateway}. */
export interface FakeGatewayOptions {
  /** Number of shards. Defaults to 1. */
  shardCount?: number
  /** Guilds listed by `READY` when a session starts. Defaults to none. */
  guildIds?: readonly string[]
  /**
   * Number of events sent again after a restart, as a real gateway does when it does not know
   * whether the bot handled them. Defaults to 0.
   */
  repeated?: number
}

/** A command sent by the bot. */
export interface SentCommand {
  readonly shardId: number
  readonly command: GatewayCommand
}

interface QueuedEvent {
  event: GatewayEvent
  receivedAt: number
}

/**
 * A gateway without Discord. Events go through JSON and arrive later, like those of a gateway in
 * another process. They wait in a queue while the bot is detached.
 *
 * A new session starts with `READY` on every shard. Like a real gateway, it calls the handlers
 * before `connect()` resolves, and sends no `READY` to a bot that comes back.
 * @example
 * const gateway = new FakeGateway()
 * await gateway.connect({ token: "token", intents: 0 }, handlers)
 * await gateway.emit("MESSAGE_CREATE", { id: "1", content: "Hello" })
 */
export class FakeGateway implements Gateway {
  /** Commands sent by the bot, oldest first. */
  readonly sent: SentCommand[] = []
  /** Whether the session with Discord is open. Stays `true` while the bot is detached. */
  online = false
  readonly #session: GatewaySession
  readonly #guildIds: readonly string[]
  readonly #repeated: number
  #handlers: GatewayHandlers | undefined
  #queue: QueuedEvent[] = []
  /** Last events given to the bot, sent again after a restart. */
  #delivered: QueuedEvent[] = []

  constructor(options: FakeGatewayOptions = {}) {
    this.#guildIds = options.guildIds ?? []
    this.#repeated = options.repeated ?? 0
    this.#session = {
      user: {
        id: "100000000000000000",
        username: "glyria",
        discriminator: "0000",
        global_name: null,
        avatar: null,
        bot: true,
      },
      applicationId: "100000000000000000",
      shardCount: options.shardCount ?? 1,
    }
  }

  async connect(
    _options: GatewayConnectOptions,
    handlers: GatewayHandlers,
  ): Promise<GatewaySession> {
    if (this.#handlers) throw new Error("The gateway is already connected. Call detach() first.")
    this.#handlers = handlers
    if (!this.online) this.#start()
    await nextTurn()
    this.#deliver()
    return copyThroughJson(this.#session)
  }

  async send(shardId: number, command: GatewayCommand): Promise<void> {
    if (!this.#handlers) throw new Error("The gateway is not connected. Call connect() first.")
    this.#checkShard(shardId)
    this.sent.push({ shardId, command: copyThroughJson(command) })
    await nextTurn()
  }

  async detach(): Promise<void> {
    this.#handlers = undefined
    this.#queue.unshift(...this.#delivered)
    this.#delivered = []
    await nextTurn()
  }

  async disconnect(): Promise<void> {
    this.#close()
    await nextTurn()
  }

  /**
   * Sends an event to the bot, as Discord would.
   * @param name - Name used by Discord, such as `MESSAGE_CREATE`
   * @param shardId - Shard that receives the event
   */
  async emit(name: string, data: unknown, shardId: number = 0): Promise<void> {
    if (!this.online) throw new Error("The gateway is offline. Call connect() first.")
    this.#checkShard(shardId)
    this.#queue.push({
      event: { shardId, name, data: copyThroughJson(data) },
      receivedAt: Date.now(),
    })
    await nextTurn()
    this.#deliver()
  }

  /** Warns the bot, for example about a long wait. */
  async warn(message: string): Promise<void> {
    await nextTurn()
    this.#handlers?.warning?.(message)
  }

  /**
   * Closes the connection for good, as Discord does with an invalid token.
   * @param closeCode - Close code of Discord, such as `4014`
   */
  async fail(closeCode: number, shardId: number = 0): Promise<void> {
    this.#checkShard(shardId)
    const handlers = this.#handlers
    this.#close()
    await nextTurn()
    handlers?.fatal(new GatewayFatalError(closeCode, shardId))
  }

  #start(): void {
    this.online = true
    const { user, applicationId, shardCount } = this.#session
    for (let shardId = 0; shardId < shardCount; shardId++) {
      const guilds = this.#guildIds
        .filter((id) => Number((BigInt(id) >> 22n) % BigInt(shardCount)) === shardId)
        .map((id) => ({ id, unavailable: true }))
      const data = {
        v: 10,
        user,
        guilds,
        session_id: `session-${shardId}`,
        resume_gateway_url: "wss://gateway.invalid",
        shard: [shardId, shardCount],
        application: { id: applicationId, flags: 0 },
      }
      this.#queue.push({ event: { shardId, name: "READY", data }, receivedAt: Date.now() })
    }
  }

  #close(): void {
    this.#handlers = undefined
    this.online = false
    this.#queue = []
    this.#delivered = []
  }

  #deliver(): void {
    while (this.#handlers) {
      const queued = this.#queue.shift()
      if (!queued) return
      const expired =
        queued.event.name === "INTERACTION_CREATE" &&
        Date.now() - queued.receivedAt > interactionLifetime
      if (expired) continue
      if (this.#repeated > 0) this.#delivered = [...this.#delivered, queued].slice(-this.#repeated)
      this.#handlers.event(copyThroughJson(queued.event))
    }
  }

  #checkShard(shardId: number): void {
    const { shardCount } = this.#session
    if (Number.isInteger(shardId) && shardId >= 0 && shardId < shardCount) return
    throw new RangeError(`Shard ${shardId} does not exist: the gateway has ${shardCount} shard(s).`)
  }
}
