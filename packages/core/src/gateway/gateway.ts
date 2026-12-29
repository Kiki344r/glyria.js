import type {
  APIUser,
  GatewayPresenceUpdateData,
  GatewayRequestChannelInfo,
  GatewayRequestGuildMembers,
  GatewayRequestSoundboardSounds,
  GatewayUpdatePresence,
  GatewayVoiceStateUpdate,
} from "discord-api-types/v10"
import type { GatewayFatalError } from "./gatewayFatalError.js"

/** An event, exactly as Discord sent it. */
export interface GatewayEvent {
  /** Shard that received the event. */
  readonly shardId: number
  /** Name used by Discord, such as `MESSAGE_CREATE`. Can be an event Glyria does not know yet. */
  readonly name: string
  /** Data of the event. IDs are always strings. */
  readonly data: unknown
}

/**
 * Commands a bot can send to Discord. Identify, resume and heartbeat are missing on purpose:
 * the gateway sends them itself.
 */
export type GatewayCommand =
  | GatewayRequestChannelInfo
  | GatewayRequestGuildMembers
  | GatewayRequestSoundboardSounds
  | GatewayUpdatePresence
  | GatewayVoiceStateUpdate

/** Options of {@link Gateway.connect}. */
export interface GatewayConnectOptions {
  /** Bot token, without the `Bot ` prefix. */
  token: string
  /** Bitfield of the intents. */
  intents: number
  /** Presence shown as soon as the bot is online. */
  presence?: GatewayPresenceUpdateData
}

/** Functions called by a {@link Gateway}. */
export interface GatewayHandlers {
  /**
   * Receives every event, in the order of its shard. Can be called before `connect()` resolves,
   * and with an event already received before a restart.
   */
  event(event: GatewayEvent): void
  /** The gateway stopped and will not reconnect, because the bot must be fixed first. */
  fatal(error: GatewayFatalError): void
  /**
   * Something the developer should know, although the gateway keeps working on it, such as a long
   * wait before connecting.
   */
  warning?(message: string): void
}

/** What the bot knows once connected. */
export interface GatewaySession {
  /** Account of the bot. */
  readonly user: APIUser
  /** ID of the application. */
  readonly applicationId: string
  /** Total number of shards. */
  readonly shardCount: number
}

/**
 * Receives events from Discord.
 *
 * The connection to Discord can outlive the bot process: a restarted bot finds it still open.
 * Heartbeats, reconnections and send limits are handled by the implementation.
 */
export interface Gateway {
  /**
   * Starts receiving events, and opens the connection to Discord unless it is already open.
   * Resolves in both cases, even though Discord sends `READY` only for a new session.
   * @throws {@link GatewayFatalError} when Discord refuses the bot
   */
  connect(options: GatewayConnectOptions, handlers: GatewayHandlers): Promise<GatewaySession>
  /**
   * Sends a command, and waits when the send limit is reached.
   * @param shardId - Shard that sends the command
   */
  send(shardId: number, command: GatewayCommand): Promise<void>
  /** Stops receiving events but stays connected to Discord, so that the bot can restart. */
  detach(): Promise<void>
  /** Ends the session. The bot appears offline. */
  disconnect(): Promise<void>
}
