import type { APIGuildScheduledEvent, APISoundboardSound, Snowflake } from "discord-api-types/v10"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** A scheduled event of a guild changed. */
export interface ScheduledEventPayload extends EventBase {
  readonly guildId: Snowflake
  /** Scheduled event as sent by Discord. */
  readonly scheduledEvent: APIGuildScheduledEvent
}

/** The interest of a user in a scheduled event changed. */
export interface ScheduledEventUserPayload extends EventBase {
  readonly guildId: Snowflake
  readonly scheduledEventId: Snowflake
  readonly userId: Snowflake
}

/** A sound of the soundboard changed. */
export interface SoundPayload extends EventBase {
  readonly guildId: Snowflake | undefined
  /** Sound as sent by Discord. */
  readonly sound: APISoundboardSound
}

/** The complete list of sounds of a guild. */
export interface SoundboardPayload extends EventBase {
  readonly guildId: Snowflake
  /** Sounds as sent by Discord. */
  readonly sounds: readonly APISoundboardSound[]
}

/** Events about scheduled events and the soundboard. */
export interface CommunityEvents {
  /** A scheduled event was created. */
  guildScheduledEventCreate: ScheduledEventPayload
  /** A scheduled event changed, started or ended. */
  guildScheduledEventUpdate: ScheduledEventPayload
  /** A scheduled event was deleted. */
  guildScheduledEventDelete: ScheduledEventPayload
  /** A user is interested in a scheduled event. */
  guildScheduledEventUserAdd: ScheduledEventUserPayload
  /** A user is no longer interested in a scheduled event. */
  guildScheduledEventUserRemove: ScheduledEventUserPayload
  /** A sound was added to the soundboard. */
  guildSoundboardSoundCreate: SoundPayload
  /** A sound of the soundboard changed. */
  guildSoundboardSoundUpdate: SoundPayload
  /** A sound of the soundboard was deleted. */
  guildSoundboardSoundDelete: EventBase & {
    readonly guildId: Snowflake
    readonly soundId: Snowflake
  }
  /** Several sounds of the soundboard changed. */
  guildSoundboardSoundsUpdate: SoundboardPayload
  /** Discord answered a request for the sounds of a guild. */
  soundboardSounds: SoundboardPayload
}

const buildScheduledEvent = (scheduledEvent: APIGuildScheduledEvent) => ({
  guildId: scheduledEvent.guild_id,
  scheduledEvent,
})

const buildScheduledEventUser = (data: {
  guild_id: Snowflake
  guild_scheduled_event_id: Snowflake
  user_id: Snowflake
}) => ({
  guildId: data.guild_id,
  scheduledEventId: data.guild_scheduled_event_id,
  userId: data.user_id,
})

const buildSound = (sound: APISoundboardSound) => ({ guildId: sound.guild_id, sound })

const buildSoundboard = (data: {
  guild_id: Snowflake
  soundboard_sounds: APISoundboardSound[]
}) => ({ guildId: data.guild_id, sounds: data.soundboard_sounds })

export const communityEvents: EventDefinitions<
  | "GUILD_SCHEDULED_EVENT_CREATE"
  | "GUILD_SCHEDULED_EVENT_UPDATE"
  | "GUILD_SCHEDULED_EVENT_DELETE"
  | "GUILD_SCHEDULED_EVENT_USER_ADD"
  | "GUILD_SCHEDULED_EVENT_USER_REMOVE"
  | "GUILD_SOUNDBOARD_SOUND_CREATE"
  | "GUILD_SOUNDBOARD_SOUND_UPDATE"
  | "GUILD_SOUNDBOARD_SOUND_DELETE"
  | "GUILD_SOUNDBOARD_SOUNDS_UPDATE"
  | "SOUNDBOARD_SOUNDS"
> = {
  GUILD_SCHEDULED_EVENT_CREATE: { intents: ["GuildScheduledEvents"], build: buildScheduledEvent },
  GUILD_SCHEDULED_EVENT_UPDATE: { intents: ["GuildScheduledEvents"], build: buildScheduledEvent },
  GUILD_SCHEDULED_EVENT_DELETE: { intents: ["GuildScheduledEvents"], build: buildScheduledEvent },
  GUILD_SCHEDULED_EVENT_USER_ADD: {
    intents: ["GuildScheduledEvents"],
    build: buildScheduledEventUser,
  },
  GUILD_SCHEDULED_EVENT_USER_REMOVE: {
    intents: ["GuildScheduledEvents"],
    build: buildScheduledEventUser,
  },
  GUILD_SOUNDBOARD_SOUND_CREATE: { intents: ["GuildExpressions"], build: buildSound },
  GUILD_SOUNDBOARD_SOUND_UPDATE: { intents: ["GuildExpressions"], build: buildSound },
  GUILD_SOUNDBOARD_SOUND_DELETE: {
    intents: ["GuildExpressions"],
    build: ({ guild_id: guildId, sound_id: soundId }) => ({ guildId, soundId }),
  },
  GUILD_SOUNDBOARD_SOUNDS_UPDATE: { intents: ["GuildExpressions"], build: buildSoundboard },
  SOUNDBOARD_SOUNDS: { intents: [], build: buildSoundboard },
}
