import type { Snowflake } from "discord-api-types/v10"
import type { User } from "../structures/user.js"
import type { AutoModerationEvents } from "./definitions/autoModerationEvents.js"
import type { ChannelEvents } from "./definitions/channelEvents.js"
import type { CommunityEvents } from "./definitions/communityEvents.js"
import type { GuildEvents } from "./definitions/guildEvents.js"
import type { IntegrationEvents } from "./definitions/integrationEvents.js"
import type { MemberEvents } from "./definitions/memberEvents.js"
import type { MessageEvents } from "./definitions/messageEvents.js"
import type { MonetizationEvents } from "./definitions/monetizationEvents.js"
import type { ShardEvents } from "./definitions/shardEvents.js"
import type { ThreadEvents } from "./definitions/threadEvents.js"
import type { VoiceEvents } from "./definitions/voiceEvents.js"
import type { EventBase } from "./dispatchTypes.js"

/** Something failed outside of the code that could have caught it. */
export interface ErrorPayload {
  readonly error: unknown
  /**
   * What failed: a listener, an update of the cache, an event Glyria could not read, or the
   * connection to Discord. After a `gateway` error, the bot is disconnected for good.
   */
  readonly source: "listener" | "cache" | "event" | "gateway"
  /** Event being handled, such as `messageCreate`. */
  readonly event: string | undefined
  /** Shard that received the event. */
  readonly shardId: number | undefined
}

/**
 * Events sent by {@link GlyriaClient}, with their payload.
 *
 * Each one comes from an event of Discord, except `ready`, `error`, `warning` and `raw`. Discord
 * can send the same event twice, or never. Fields whose description says "as sent by Discord" keep
 * the names of the Discord documentation.
 */
export interface ClientEvents
  extends
    ShardEvents,
    GuildEvents,
    CommunityEvents,
    MemberEvents,
    AutoModerationEvents,
    ChannelEvents,
    ThreadEvents,
    MessageEvents,
    VoiceEvents,
    IntegrationEvents,
    MonetizationEvents {
  /** The bot is connected. Sent once per `login()`, even when the session was still open. */
  ready: {
    /** User of the bot. */
    readonly user: User
    readonly applicationId: Snowflake
    /** Total number of shards. */
    readonly shardCount: number
  }
  /**
   * An error nobody caught, such as one thrown by a listener. Printed in the console when nobody
   * listens to this event.
   */
  error: ErrorPayload
  /**
   * Something you should know, although the bot keeps working, such as a long wait before
   * connecting. Printed in the console when nobody listens to this event.
   */
  warning: { readonly message: string }
  /**
   * Any event, exactly as Discord sent it, as soon as it arrives. Also sent for the events Glyria
   * does not know yet.
   */
  raw: EventBase & {
    /** Name used by Discord, such as `MESSAGE_CREATE`. */
    readonly name: string
    readonly data: unknown
  }
}

/** Name of an event sent by {@link GlyriaClient}. */
export type ClientEventName = keyof ClientEvents
