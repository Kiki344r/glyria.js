import type { Snowflake } from "discord-api-types/v10"
import { GatewayOpcodes } from "discord-api-types/v10"
import type { Cache } from "../cache/cache.js"
import type { ClientEventName, ClientEvents, ErrorPayload } from "../events/clientEvents.js"
import type { DispatchData } from "../events/dispatchTypes.js"
import { eventsByName } from "../events/eventDefinitions.js"
import { EventDispatcher } from "../events/eventDispatcher.js"
import type { Gateway, GatewayCommand, GatewayEvent, GatewaySession } from "../gateway/gateway.js"
import type { GatewayFatalError } from "../gateway/gatewayFatalError.js"
import { ChannelManager } from "../managers/channelManager.js"
import { GuildManager } from "../managers/guildManager.js"
import { UserManager } from "../managers/userManager.js"
import { WebhookManager } from "../managers/webhookManager.js"
import type { Rest } from "../rest/rest.js"
import { MemoryStore } from "../store/memoryStore.js"
import type { Store } from "../store/store.js"
import { User } from "../structures/user.js"
import type { ClientOptions } from "./clientOptions.js"
import type { EventListener } from "./eventEmitter.js"
import { EventEmitter } from "./eventEmitter.js"
import { hasIntent, toIntentBitfield } from "./intents.js"
import type { PresenceOptions } from "./presence.js"
import { toPresenceData } from "./presence.js"
import { resolveToken } from "./token.js"

/**
 * Connection state of a {@link GlyriaClient}: not connected, opening the connection, or receiving
 * events.
 */
export type ClientStatus = "idle" | "connecting" | "ready"

/** One call to `login()`. A new one never receives the events of the previous one. */
interface Connection {
  /** Events received before the client knows its user. `undefined` once they are handled. */
  early: GatewayEvent[] | undefined
  /** Why the gateway stopped before the client was ready. */
  failure?: GatewayFatalError
}

/**
 * Connects your bot to Discord and sends its events.
 * @events ClientEvents
 * @example
 * const client = new GlyriaClient({ intents: ["Guilds", "GuildMessages"], gateway, rest })
 *
 * client.on("messageCreate", async ({ message }) => {
 *   if (message.content === "!ping") await message.reply("Pong!")
 * })
 *
 * await client.login()
 */
export class GlyriaClient {
  /** Raw access to the Discord API, for everything Glyria does not cover yet. */
  readonly api: Rest
  /** Cache given in the options. `undefined` when the bot has none. */
  readonly cache: Cache | undefined
  /** State of the bot, such as cooldowns and sessions. */
  readonly store: Store

  // Private, so that printing the client never shows the token.
  readonly #token: string | undefined
  readonly #gateway: Gateway
  readonly #intents: number
  readonly #emitter: EventEmitter<ClientEvents>
  readonly #dispatcher: EventDispatcher
  #presence: PresenceOptions | undefined
  /** Whether the presence changed since the gateway received it with `connect()`. */
  #presenceChanged = false
  #status: ClientStatus = "idle"
  #connection: Connection | undefined
  #session: GatewaySession | undefined
  #user: User | undefined

  /**
   * @param options - Intents, connection and optional modules
   * @throws When an intent does not exist
   */
  constructor(options: ClientOptions) {
    this.#intents = toIntentBitfield(options.intents)
    this.#token = options.token
    this.#gateway = options.gateway
    this.#presence = options.presence
    this.api = options.rest
    this.cache = options.cache
    this.store = options.store ?? new MemoryStore()
    this.#emitter = new EventEmitter((error, name, event) =>
      this.#onListenerError(error, name, event),
    )
    this.#dispatcher = new EventDispatcher({
      client: this,
      emitter: this.#emitter,
      cache: options.cache,
      followsMembers: hasIntent(this.#intents, "GuildMembers"),
      onError: (payload) => this.#reportError(payload),
    })
  }

  /** Guilds the bot is a member of. */
  get guilds(): GuildManager {
    return new GuildManager(this)
  }

  /** Channels and threads. */
  get channels(): ChannelManager {
    return new ChannelManager(this)
  }

  /** Discord users. */
  get users(): UserManager {
    return new UserManager(this)
  }

  /** Webhooks. */
  get webhooks(): WebhookManager {
    return new WebhookManager(this)
  }

  /** Current connection state. */
  get status(): ClientStatus {
    return this.#status
  }

  /**
   * User of the bot.
   * @throws Before the first `login()`
   */
  get user(): User {
    return this.#known(this.#user, "user")
  }

  /**
   * ID of the application.
   * @throws Before the first `login()`
   */
  get applicationId(): Snowflake {
    return this.#known(this.#session, "applicationId").applicationId
  }

  /**
   * Total number of shards.
   * @throws Before the first `login()`
   */
  get shardCount(): number {
    return this.#known(this.#session, "shardCount").shardCount
  }

  /**
   * Listens to an event. The listener can be asynchronous: what it throws is sent by the `error`
   * event, and the next events do not wait for it.
   * @param name - Name of the event
   * @param listener - Called each time the event is sent
   * @example
   * client.on("guildMemberAdd", async ({ member }) => {
   *   await member.addRole(roleId)
   * })
   */
  on<Name extends ClientEventName>(name: Name, listener: EventListener<ClientEvents[Name]>): this {
    return this.#listen(name, listener, false)
  }

  /**
   * Listens to an event, and stops after the first one.
   * @param name - Name of the event
   * @param listener - Called once
   */
  once<Name extends ClientEventName>(
    name: Name,
    listener: EventListener<ClientEvents[Name]>,
  ): this {
    return this.#listen(name, listener, true)
  }

  /**
   * Stops listening to an event.
   * @param name - Name of the event
   * @param listener - Function given to {@link GlyriaClient.on}
   */
  off<Name extends ClientEventName>(name: Name, listener: EventListener<ClientEvents[Name]>): this {
    this.#emitter.remove(name, listener)
    return this
  }

  /**
   * Connects to Discord. A bot that restarts finds its session still open, and does not connect
   * again.
   * @returns Resolves when the bot is connected, after the `ready` event
   * @throws When no token is found, or {@link GatewayFatalError} when Discord refuses the bot
   */
  async login(): Promise<void> {
    if (this.#status !== "idle") {
      throw new Error(`The client is already ${this.#status}. Call destroy() or detach() first.`)
    }
    const token = resolveToken(this.#token)
    const connection: Connection = { early: [] }
    this.#connection = connection
    this.#status = "connecting"
    this.#presenceChanged = false
    for (const name of this.#emitter.names()) this.#warnMissingIntent(name)
    const session = await this.#connect(connection, token)
    if (this.#connection !== connection) {
      throw new Error("The client was stopped before it could connect.")
    }
    this.#session = session
    this.#user = new User(this, session.user)
    this.#status = "ready"
    const { applicationId, shardCount } = session
    this.#emitter.emit("ready", { user: this.#user, applicationId, shardCount })
    const early = connection.early ?? []
    connection.early = undefined
    for (const event of early) this.#receive(connection, event)
  }

  /** Closes the session with Discord: the bot appears offline. Use it to stop the bot for good. */
  async destroy(): Promise<void> {
    this.#reset()
    await this.#gateway.disconnect()
    await this.#dispatcher.drain()
  }

  /**
   * Stops receiving events but stays connected to Discord. Use it before restarting the bot: the
   * next `login()` receives the events sent in the meantime.
   */
  async detach(): Promise<void> {
    this.#reset()
    await this.#gateway.detach()
    await this.#dispatcher.drain()
  }

  /**
   * Changes the status and activity of the bot.
   * @throws Before the bot is connected: use the `presence` option instead
   * @example
   * await client.setPresence({ activity: { type: "custom", name: "Reading the rules" } })
   */
  async setPresence(presence: PresenceOptions): Promise<void> {
    const shards = Array.from({ length: this.shardCount }, (_, shardId) => shardId)
    this.#presence = presence
    this.#presenceChanged = true
    await Promise.all(shards.map((shardId) => this.#sendPresence(shardId, presence)))
  }

  /**
   * Sends a command to the gateway, such as a request for the members of a guild.
   * @param shardId - Shard that sends the command, see {@link GlyriaClient.shardIdOf}
   * @example
   * await client.sendCommand(client.shardIdOf(guildId), {
   *   op: GatewayOpcodes.RequestGuildMembers,
   *   d: { guild_id: guildId, query: "", limit: 0 },
   * })
   */
  sendCommand(shardId: number, command: GatewayCommand): Promise<void> {
    return this.#gateway.send(shardId, command)
  }

  /** Finds the shard that receives the events of a guild. */
  shardIdOf(guildId: Snowflake): number {
    return Number((BigInt(guildId) >> 22n) % BigInt(this.shardCount))
  }

  #listen<Name extends ClientEventName>(
    name: Name,
    listener: EventListener<ClientEvents[Name]>,
    once: boolean,
  ): this {
    this.#emitter.add(name, listener, once)
    if (this.#status !== "idle") this.#warnMissingIntent(name)
    return this
  }

  async #connect(connection: Connection, token: string): Promise<GatewaySession> {
    const presence = this.#presence && { presence: toPresenceData(this.#presence) }
    try {
      const session = await this.#gateway.connect(
        { token, intents: this.#intents, ...presence },
        {
          event: (event) => this.#receive(connection, event),
          fatal: (error) => this.#onFatal(connection, error),
          warning: (message) => this.#onWarning(connection, message),
        },
      )
      if (connection.failure) throw connection.failure
      return session
    } catch (error) {
      if (this.#connection === connection) this.#reset()
      throw error
    }
  }

  #receive(connection: Connection, event: GatewayEvent): void {
    if (this.#connection !== connection) return
    if (connection.early) {
      connection.early.push(event)
      return
    }
    if (event.name === "USER_UPDATE") {
      this.#user = new User(this, event.data as DispatchData["USER_UPDATE"])
    }
    // A new session starts with the presence given to `connect()`.
    if (event.name === "READY" && this.#presenceChanged && this.#presence) {
      this.#sendPresence(event.shardId, this.#presence).catch((error: unknown) =>
        this.#reportError({
          error,
          source: "gateway",
          event: "shardReady",
          shardId: event.shardId,
        }),
      )
    }
    this.#dispatcher.handle(event)
  }

  #onFatal(connection: Connection, error: GatewayFatalError): void {
    if (this.#connection !== connection) return
    if (this.#status === "connecting") {
      // `login()` is still running, and throws it.
      connection.failure = error
      return
    }
    this.#reset()
    this.#reportError({ error, source: "gateway", event: undefined, shardId: error.shardId })
  }

  #onWarning(connection: Connection, message: string): void {
    if (this.#connection !== connection) return
    if (this.#emitter.has("warning")) this.#emitter.emit("warning", { message })
    else console.warn(message)
  }

  #reset(): void {
    this.#connection = undefined
    this.#status = "idle"
  }

  #sendPresence(shardId: number, presence: PresenceOptions): Promise<void> {
    return this.sendCommand(shardId, {
      op: GatewayOpcodes.PresenceUpdate,
      d: toPresenceData(presence),
    })
  }

  #onListenerError(error: unknown, name: ClientEventName, event: unknown): void {
    if (name === "error") {
      // Sending it again would call the same listener forever.
      console.error("A listener of the `error` event failed:", error)
      return
    }
    const { shardId } = event as { shardId?: number }
    this.#reportError({ error, source: "listener", event: name, shardId })
  }

  #reportError(payload: ErrorPayload): void {
    if (this.#emitter.has("error")) {
      this.#emitter.emit("error", payload)
      return
    }
    const origin = payload.event ? `${payload.source}, "${payload.event}"` : payload.source
    console.error(
      `Uncaught error (${origin}). Use client.on("error", …) to handle it.`,
      payload.error,
    )
  }

  /** Without its intent, an event never comes: the most common reason a listener stays silent. */
  #warnMissingIntent(name: ClientEventName): void {
    const intents = eventsByName.get(name)?.intents ?? []
    if (intents.length === 0 || intents.some((intent) => hasIntent(this.#intents, intent))) return
    const wanted = intents.map((intent) => `"${intent}"`).join(" or ")
    process.emitWarning(`The event "${name}" needs ${wanted} in \`intents\`.`, {
      type: "GlyriaWarning",
    })
  }

  #known<Value>(value: Value | undefined, name: string): Value {
    if (value !== undefined) return value
    throw new Error(`client.${name} is unknown before the bot is connected. Await login() first.`)
  }
}
