import type {
  APIStageInstance,
  APIVoiceState,
  Snowflake,
  VoiceChannelEffectSendAnimationType,
} from "discord-api-types/v10"
import { Emoji } from "../../structures/emoji.js"
import { Member } from "../../structures/member.js"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** A stage changed. */
export interface StagePayload extends EventBase {
  readonly guildId: Snowflake
  readonly channelId: Snowflake
  /** Stage as sent by Discord. */
  readonly stageInstance: APIStageInstance
}

/** Events about voice channels and stages. */
export interface VoiceEvents {
  /**
   * A user joined, left or changed a voice channel, or was muted. Discord does not send the
   * channel the user comes from.
   */
  voiceStateUpdate: EventBase & {
    readonly userId: Snowflake
    readonly guildId: Snowflake | undefined
    /** Channel of the user. `undefined` when they left. */
    readonly channelId: Snowflake | undefined
    readonly member: Member | undefined
    /** State as sent by Discord. */
    readonly voiceState: APIVoiceState
  }
  /** Server to connect to in order to talk in a voice channel. */
  voiceServerUpdate: EventBase & {
    readonly guildId: Snowflake
    /** Secret of the voice connection. */
    readonly token: string
    /** `undefined` while Discord looks for another server: disconnect and wait. */
    readonly endpoint: string | undefined
  }
  /** Someone sent an emoji or a sound in the voice channel of the bot. */
  voiceChannelEffectSend: EventBase & {
    readonly guildId: Snowflake
    readonly channelId: Snowflake
    readonly userId: Snowflake
    readonly emoji: Emoji | undefined
    readonly animationType: VoiceChannelEffectSendAnimationType | undefined
    readonly animationId: number | undefined
    readonly soundId: Snowflake | number | undefined
    /** From 0 to 1. */
    readonly soundVolume: number | undefined
  }
  /** The text shown under the name of a voice channel changed. */
  voiceChannelStatusUpdate: EventBase & {
    readonly guildId: Snowflake
    readonly channelId: Snowflake
    readonly status: string | undefined
  }
  /** Someone joined an empty voice channel, or the last user left. */
  voiceChannelStartTimeUpdate: EventBase & {
    readonly guildId: Snowflake
    readonly channelId: Snowflake
    /** `undefined` when the channel is empty. */
    readonly voiceStartedAt: Date | undefined
  }
  /** A stage started. */
  stageInstanceCreate: StagePayload
  /** A stage changed, such as its topic. */
  stageInstanceUpdate: StagePayload
  /** A stage ended. */
  stageInstanceDelete: StagePayload
}

const buildStage = (stageInstance: APIStageInstance) => ({
  guildId: stageInstance.guild_id,
  channelId: stageInstance.channel_id,
  stageInstance,
})

export const voiceEvents: EventDefinitions<
  | "VOICE_STATE_UPDATE"
  | "VOICE_SERVER_UPDATE"
  | "VOICE_CHANNEL_EFFECT_SEND"
  | "VOICE_CHANNEL_STATUS_UPDATE"
  | "VOICE_CHANNEL_START_TIME_UPDATE"
  | "STAGE_INSTANCE_CREATE"
  | "STAGE_INSTANCE_UPDATE"
  | "STAGE_INSTANCE_DELETE"
> = {
  VOICE_STATE_UPDATE: {
    intents: ["GuildVoiceStates"],
    build: (voiceState, { client }) => ({
      userId: voiceState.user_id,
      guildId: voiceState.guild_id,
      channelId: voiceState.channel_id ?? undefined,
      member:
        voiceState.member && voiceState.guild_id !== undefined
          ? new Member(client, voiceState.guild_id, voiceState.member)
          : undefined,
      voiceState,
    }),
  },
  VOICE_SERVER_UPDATE: {
    intents: [],
    build: ({ guild_id: guildId, token, endpoint }) => ({
      guildId,
      token,
      endpoint: endpoint ?? undefined,
    }),
  },
  VOICE_CHANNEL_EFFECT_SEND: {
    intents: ["GuildVoiceStates"],
    build: (data) => ({
      guildId: data.guild_id,
      channelId: data.channel_id,
      userId: data.user_id,
      emoji: data.emoji ? new Emoji(data.emoji) : undefined,
      animationType: data.animation_type ?? undefined,
      animationId: data.animation_id,
      soundId: data.sound_id,
      soundVolume: data.sound_volume,
    }),
  },
  VOICE_CHANNEL_STATUS_UPDATE: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, id, status }) => ({
      guildId,
      channelId: id,
      status: status ?? undefined,
    }),
  },
  VOICE_CHANNEL_START_TIME_UPDATE: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, id, voice_start_time: seconds }) => ({
      guildId,
      channelId: id,
      voiceStartedAt: seconds ? new Date(seconds * 1000) : undefined,
    }),
  },
  STAGE_INSTANCE_CREATE: { intents: ["Guilds"], build: buildStage },
  STAGE_INSTANCE_UPDATE: { intents: ["Guilds"], build: buildStage },
  STAGE_INSTANCE_DELETE: { intents: ["Guilds"], build: buildStage },
}
