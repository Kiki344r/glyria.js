import type { Snowflake } from "discord-api-types/v10"
import type { AnyChannel, GuildBasedChannel } from "../../structures/channels/createChannel.js"
import { createChannel } from "../../structures/channels/createChannel.js"
import { parseDate } from "../../structures/structure.js"
import type { ChannelEventBase, EventBase, EventDefinitions } from "../dispatchTypes.js"

/** Events about channels, except threads. */
export interface ChannelEvents {
  /** A channel was created. */
  channelCreate: EventBase & { readonly channel: GuildBasedChannel }
  /**
   * A channel changed. Also sent when the bot can see it again, or no longer: see
   * {@link Channel.obfuscated}.
   */
  channelUpdate: EventBase & {
    readonly channel: GuildBasedChannel
    /** Channel before the change, when a cache had it. */
    readonly previous: AnyChannel | undefined
  }
  /** A channel was deleted, with its messages and threads. */
  channelDelete: EventBase & { readonly channel: GuildBasedChannel }
  /** A message was pinned or unpinned. Not sent when a pinned message is deleted. */
  channelPinsUpdate: ChannelEventBase & {
    /** When the last pinned message was pinned. */
    readonly lastPinAt: Date | undefined
  }
  /** Discord answered a request for the state of the voice channels of a guild. */
  channelInfo: EventBase & {
    readonly guildId: Snowflake
    readonly channels: readonly VoiceChannelInfo[]
  }
}

/** State of a voice channel that is not part of the channel itself. */
export interface VoiceChannelInfo {
  readonly id: Snowflake
  /** Text shown under the name of the channel. */
  readonly status: string | undefined
  /** Since when someone is in the channel. */
  readonly voiceStartedAt: Date | undefined
}

export const channelEvents: EventDefinitions<
  "CHANNEL_CREATE" | "CHANNEL_UPDATE" | "CHANNEL_DELETE" | "CHANNEL_PINS_UPDATE" | "CHANNEL_INFO"
> = {
  CHANNEL_CREATE: {
    intents: ["Guilds"],
    build: (data, { client }) => ({ channel: createChannel(client, data) as GuildBasedChannel }),
  },
  CHANNEL_UPDATE: {
    intents: ["Guilds"],
    build: (data, { client, previous }) => ({
      channel: createChannel(client, data) as GuildBasedChannel,
      previous: previous && createChannel(client, previous),
    }),
  },
  CHANNEL_DELETE: {
    intents: ["Guilds"],
    build: (data, { client }) => ({ channel: createChannel(client, data) as GuildBasedChannel }),
  },
  CHANNEL_PINS_UPDATE: {
    intents: ["Guilds", "DirectMessages"],
    build: (data) => ({
      channelId: data.channel_id,
      guildId: data.guild_id,
      lastPinAt: parseDate(data.last_pin_timestamp),
    }),
  },
  CHANNEL_INFO: {
    intents: [],
    build: ({ guild_id: guildId, channels }) => ({
      guildId,
      channels: channels.map(({ id, status, voice_start_time: seconds }) => ({
        id,
        status: status ?? undefined,
        voiceStartedAt: seconds ? new Date(seconds * 1000) : undefined,
      })),
    }),
  },
}
