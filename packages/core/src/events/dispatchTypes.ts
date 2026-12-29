import type { GatewayDispatchPayload, Snowflake } from "discord-api-types/v10"
import type { IntentName } from "../client/intents.js"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { PreviousStates } from "../cache/sync/previousStates.js"
import type { ClientEvents } from "./clientEvents.js"

/** Name used by Discord, such as `MESSAGE_CREATE`. */
export type DispatchName = `${GatewayDispatchPayload["t"]}`

/** Data sent by Discord, by event. */
export type DispatchData = {
  [Payload in GatewayDispatchPayload as `${Payload["t"]}`]: Payload["d"]
}

type CamelCase<Name extends string> = Name extends `${infer Head}_${infer Tail}`
  ? `${Lowercase<Head>}${Capitalize<CamelCase<Tail>>}`
  : Lowercase<Name>

/** Events whose name would not say that they are about one shard. */
export interface RenamedEvents {
  READY: "shardReady"
  RESUMED: "shardResumed"
}

/** Name of an event in Glyria, such as `messageCreate`. */
export type EventName<Name extends DispatchName> = Name extends keyof RenamedEvents
  ? RenamedEvents[Name]
  : CamelCase<Name>

/** What is needed to build an event, besides its data. */
export interface BuildContext<Name extends DispatchName> {
  readonly client: GlyriaClient
  /** State before the event, when a cache had it. */
  readonly previous: Name extends keyof PreviousStates
    ? PreviousStates[Name] | undefined
    : undefined
  /** Whether the bot joined the guild, for `GUILD_CREATE` only. */
  readonly joined: boolean
}

/** How to send an event of Discord to the listeners. */
export interface EventDefinition<Name extends DispatchName> {
  /** Any of these intents is enough. Empty when none is needed. */
  readonly intents: readonly IntentName[]
  /** Builds the payload, without its shard. */
  build(
    data: DispatchData[Name],
    context: BuildContext<Name>,
  ): EventName<Name> extends keyof ClientEvents
    ? Omit<ClientEvents[EventName<Name>], "shardId">
    : never
}

/** Definitions of several events. */
export type EventDefinitions<Name extends DispatchName = DispatchName> = {
  readonly [Key in Name]: EventDefinition<Key>
}

/** Fields present in every event. */
export interface EventBase {
  /** Shard that received the event. */
  readonly shardId: number
}

/** Fields of the events that happen in a guild or in a direct message. */
export interface ChannelEventBase extends EventBase {
  readonly channelId: Snowflake
  /** `undefined` in a direct message. */
  readonly guildId: Snowflake | undefined
}
