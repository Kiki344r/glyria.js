import type { GuildManager, UserManager } from "./managers.js"
import type { Guild, Message, User } from "./structures.js"

/** Connection state of a {@link GlyriaClient}. */
export enum ClientStatus {
  /** Not connected yet. */
  Idle,
  /** Opening the connection. */
  Connecting,
  /** Receiving events. */
  Ready,
}

/** Name of a gateway intent. */
export type IntentName = "Guilds" | "GuildMembers" | "GuildMessages" | "MessageContent"

/** Options of {@link GlyriaClient}. */
export interface ClientOptions {
  /** Events the bot wants to receive. */
  intents: readonly IntentName[]
  /** Bot token. Reads `TOKEN` from the environment when omitted. */
  token?: string
}

/** Fields present in every event. */
export interface EventBase {
  /** Shard that received the event. */
  readonly shardId: number
}

/** Events sent by {@link GlyriaClient}, with their payload. */
export interface ClientEvents {
  /** A shard is connected. */
  ready: EventBase & { user: User }
  /** The bot joined a guild, or a guild became available. */
  guildCreate: EventBase & { guild: Guild }
  /** A message was sent. */
  messageCreate: EventBase & { message: Message }
  /** Any event, exactly as Discord sent it. */
  raw: EventBase & { name: string; data: unknown }
}

/** Sends events to listeners. */
export declare class EventSource<Events> {
  /**
   * Listens to an event.
   * @param name - Name of the event
   * @param listener - Called each time the event is sent
   * @example
   * client.on("ready", ({ shardId }) => {
   *   console.log(`Shard ${shardId} is ready`)
   * })
   */
  on<Name extends keyof Events>(name: Name, listener: (event: Events[Name]) => void): this
  /**
   * Stops listening to an event.
   * @param name - Name of the event
   * @param listener - Function given to {@link EventSource.on}
   */
  off<Name extends keyof Events>(name: Name, listener: (event: Events[Name]) => void): this
}

/**
 * Connects your bot to Discord and sends its events.
 * @events ClientEvents
 * @example
 * import { GlyriaClient } from "@glyria/bot"
 *
 * const client = new GlyriaClient({ intents: ["Guilds"] })
 * await client.login()
 */
export declare class GlyriaClient extends EventSource<ClientEvents> implements AsyncDisposable {
  /** @param options - Intents and connection settings */
  constructor(options: ClientOptions)
  /** Guilds the bot is a member of. */
  readonly guilds: GuildManager
  /** Discord users. */
  readonly users: UserManager
  /** Options the client was created with. */
  readonly options: ClientOptions
  /** Current connection state. */
  get status(): ClientStatus
  /** User of the bot, once connected. */
  get user(): User | null
  /** Token used to connect. Keep it private. */
  token: string | null
  /**
   * Connects to Discord.
   * @param token - Bot token, instead of the one from {@link ClientOptions}
   * @returns Resolves when the first shard is ready
   * @throws When no token is found
   */
  login(token?: string): Promise<void>
  /** Closes the connection and stops the client. */
  destroy(): Promise<void>
  /**
   * Whether the client is receiving events.
   * @deprecated Compare {@link GlyriaClient.status} with {@link ClientStatus} instead.
   */
  isReady(): boolean
  /** Same as {@link GlyriaClient.destroy}, for `await using`. */
  [Symbol.asyncDispose](): Promise<void>
  /**
   * Creates a client and connects it.
   * @param options - Intents and connection settings
   */
  static connect(options: ClientOptions): Promise<GlyriaClient>
}
