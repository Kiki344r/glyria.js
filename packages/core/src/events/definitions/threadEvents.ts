import type { APIChannel, APIThreadMember, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../../client/glyriaClient.js"
import { createChannel } from "../../structures/channels/createChannel.js"
import type { ThreadChannel } from "../../structures/channels/threadChannel.js"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** Events about threads and forum posts. */
export interface ThreadEvents {
  /** A thread was created, or the bot was added to a private one. */
  threadCreate: EventBase & {
    readonly thread: ThreadChannel
    /** Whether the thread is new. `false` when the bot was added to it. */
    readonly newlyCreated: boolean
  }
  /** A thread changed, or was opened again. */
  threadUpdate: EventBase & {
    readonly thread: ThreadChannel
    /** Thread before the change, when a cache had it. */
    readonly previous: ThreadChannel | undefined
  }
  /** A thread was deleted. Not sent for the threads of a deleted channel. */
  threadDelete: EventBase & {
    readonly threadId: Snowflake
    readonly guildId: Snowflake
    /** Channel that contained the thread. */
    readonly parentId: Snowflake
    /** Thread before it was deleted, when a cache had it. */
    readonly previous: ThreadChannel | undefined
  }
  /** The bot can see a channel it could not see before. Lists its active threads. */
  threadListSync: EventBase & {
    readonly guildId: Snowflake
    /** Channels whose threads are listed. `undefined` for the whole guild. */
    readonly channelIds: readonly Snowflake[] | undefined
    readonly threads: readonly ThreadChannel[]
  }
  /** The bot became a member of a thread, or its settings in the thread changed. */
  threadMemberUpdate: EventBase & {
    readonly guildId: Snowflake
    readonly threadId: Snowflake | undefined
    /** Member as sent by Discord. */
    readonly threadMember: APIThreadMember
  }
  /**
   * Users were added to a thread or removed from it. Only sent about the bot without the
   * `GuildMembers` intent.
   */
  threadMembersUpdate: EventBase & {
    readonly guildId: Snowflake
    readonly threadId: Snowflake
    /** Number of members, 50 at most. */
    readonly memberCount: number
    readonly addedUserIds: readonly Snowflake[]
    readonly removedUserIds: readonly Snowflake[]
  }
}

const toThread = (client: GlyriaClient, data: object, guildId?: Snowflake): ThreadChannel =>
  createChannel(client, data as APIChannel, guildId) as ThreadChannel

export const threadEvents: EventDefinitions<
  | "THREAD_CREATE"
  | "THREAD_UPDATE"
  | "THREAD_DELETE"
  | "THREAD_LIST_SYNC"
  | "THREAD_MEMBER_UPDATE"
  | "THREAD_MEMBERS_UPDATE"
> = {
  THREAD_CREATE: {
    intents: ["Guilds"],
    build: ({ newly_created: newlyCreated = false, ...data }, { client }) => ({
      thread: toThread(client, data),
      newlyCreated,
    }),
  },
  THREAD_UPDATE: {
    intents: ["Guilds"],
    build: (data, { client, previous }) => ({
      thread: toThread(client, data),
      previous: previous && toThread(client, previous),
    }),
  },
  THREAD_DELETE: {
    intents: ["Guilds"],
    build: (data, { client, previous }) => ({
      threadId: data.id,
      guildId: data.guild_id,
      parentId: data.parent_id,
      previous: previous && toThread(client, previous),
    }),
  },
  THREAD_LIST_SYNC: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, channel_ids: channelIds, threads }, { client }) => ({
      guildId,
      channelIds,
      threads: threads.map((data) => toThread(client, data, guildId)),
    }),
  },
  THREAD_MEMBER_UPDATE: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, ...threadMember }) => ({
      guildId,
      threadId: threadMember.id,
      threadMember,
    }),
  },
  THREAD_MEMBERS_UPDATE: {
    intents: ["Guilds", "GuildMembers"],
    build: (data) => ({
      guildId: data.guild_id,
      threadId: data.id,
      memberCount: data.member_count,
      addedUserIds: (data.added_members ?? []).flatMap((member) => member.user_id ?? []),
      removedUserIds: data.removed_member_ids ?? [],
    }),
  },
}
