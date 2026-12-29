import type { ChannelType, Snowflake, ThreadAutoArchiveDuration } from "discord-api-types/v10"
import type { CategoryChannel } from "../structures/channels/categoryChannel.js"
import type { ForumChannel } from "../structures/channels/forumChannel.js"
import type { PermissionOverwriteOptions } from "../structures/channels/guildChannel.js"
import type { TextChannel } from "../structures/channels/textChannel.js"
import type { VoiceChannel } from "../structures/channels/voiceChannel.js"

/** Changes to a channel. What is omitted does not change. */
export interface EditChannelOptions {
  /** 1 to 100 characters. */
  name?: string
  /** Text shown at the top of the channel. `null` removes it. */
  topic?: string | null
  /** ID of the category. `null` takes the channel out of its category. */
  parentId?: Snowflake | null
  /** Place in the list. */
  position?: number
  /** Whether the channel is age-restricted. */
  nsfw?: boolean
  /** Seconds a member waits between two messages, 21,600 at most. `0` for no wait. */
  slowmodeSeconds?: number
  /** Sound quality of a voice channel, in bits per second. */
  bitrate?: number
  /** Number of users who can join a voice channel. `0` for no limit. */
  userLimit?: number
  /** Replaces every permission changed by the channel. */
  permissionOverwrites?: readonly PermissionOverwriteOptions[]
}

/** Changes to a thread. What is omitted does not change. */
export interface EditThreadOptions {
  /** 1 to 100 characters. */
  name?: string
  /** Closes the thread, or opens it again. */
  archived?: boolean
  /** Whether only moderators can open the thread again. */
  locked?: boolean
  /** Whether members can add other members to a private thread. */
  invitable?: boolean
  /** Minutes without activity before the thread closes. */
  autoArchiveMinutes?: ThreadAutoArchiveMinutes
  /** Seconds a member waits between two messages, 21,600 at most. `0` for no wait. */
  slowmodeSeconds?: number
  /** IDs of the tags of a post, up to 5. */
  tagIds?: readonly Snowflake[]
}

/** Minutes without activity before a thread closes: an hour, a day, three days or a week. */
export type ThreadAutoArchiveMinutes =
  `${ThreadAutoArchiveDuration}` extends `${infer N extends number}` ? N : never

/** Channels that can be created, by kind. */
export interface CreatedChannels {
  text: TextChannel
  announcement: TextChannel
  voice: VoiceChannel
  stage: VoiceChannel
  forum: ForumChannel
  media: ForumChannel
  category: CategoryChannel
}

/** A new channel. */
export interface CreateChannelOptions<
  Kind extends keyof CreatedChannels = keyof CreatedChannels,
> extends EditChannelOptions {
  /** 1 to 100 characters. */
  name: string
  /** Defaults to `text`. */
  type?: Kind
}

/** Numbers used by Discord. */
export const channelTypes = {
  text: 0,
  announcement: 5,
  voice: 2,
  stage: 13,
  forum: 15,
  media: 16,
  category: 4,
} as const satisfies Record<keyof CreatedChannels, ChannelType>
