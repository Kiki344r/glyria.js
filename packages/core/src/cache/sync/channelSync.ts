import type { APIChannel, ThreadChannelType } from "discord-api-types/v10"
import { ChannelType } from "discord-api-types/v10"
import { omit } from "../../structures/omit.js"
import type { CacheAccess } from "../cacheAccess.js"
import { settle } from "../cacheAccess.js"
import type { CacheSyncs } from "./cacheSync.js"

const isThread = (channel: APIChannel): channel is APIChannel & { type: ThreadChannelType } =>
  channel.type === ChannelType.PublicThread ||
  channel.type === ChannelType.PrivateThread ||
  channel.type === ChannelType.AnnouncementThread

const parentOf = (channel: APIChannel): string | null | undefined =>
  "parent_id" in channel ? channel.parent_id : undefined

/** Discord does not list what disappears with a channel: its messages, threads and their messages. */
const deleteChannels = async (
  cache: CacheAccess,
  guildId: string,
  ids: ReadonlySet<string>,
): Promise<void> => {
  const messages = await cache.list("message", guildId)
  await settle([
    ...[...ids].map((id) => cache.delete("channel", id)),
    ...messages
      .filter((message) => ids.has(message.channel_id))
      .map((message) => cache.delete("message", message.id)),
  ])
}

export const channelSyncs: CacheSyncs<
  | "CHANNEL_CREATE"
  | "CHANNEL_UPDATE"
  | "CHANNEL_DELETE"
  | "THREAD_CREATE"
  | "THREAD_UPDATE"
  | "THREAD_DELETE"
  | "THREAD_LIST_SYNC"
> = {
  CHANNEL_CREATE: {
    kinds: ["channel"],
    run: (channel, { cache }) => cache.set("channel", channel.id, channel, channel.guild_id),
  },
  CHANNEL_UPDATE: {
    kinds: ["channel"],
    async run(channel, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("channel", channel.id) : undefined
      await cache.set("channel", channel.id, channel, channel.guild_id)
      return previous
    },
  },
  CHANNEL_DELETE: {
    kinds: ["channel", "message"],
    async run({ id, guild_id: guildId }, { cache }) {
      const channels = await cache.list("channel", guildId)
      const threads = channels.filter((channel) => isThread(channel) && parentOf(channel) === id)
      await deleteChannels(cache, guildId, new Set([id, ...threads.map((thread) => thread.id)]))
    },
  },
  THREAD_CREATE: {
    kinds: ["channel"],
    run: (thread, { cache }) =>
      cache.set(
        "channel",
        thread.id,
        omit(thread, ["newly_created"]) as APIChannel,
        thread.guild_id,
      ),
  },
  THREAD_UPDATE: {
    kinds: ["channel"],
    async run(thread, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("channel", thread.id) : undefined
      await cache.set("channel", thread.id, thread as APIChannel, thread.guild_id)
      return previous
    },
  },
  THREAD_DELETE: {
    kinds: ["channel", "message"],
    async run({ id, guild_id: guildId }, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("channel", id) : undefined
      await deleteChannels(cache, guildId, new Set([id]))
      return previous
    },
  },
  // Lists every active thread of the given channels: the others are gone.
  THREAD_LIST_SYNC: {
    kinds: ["channel"],
    async run({ guild_id: guildId, channel_ids: parentIds, threads }, { cache }) {
      const active = new Set(threads.map(({ id }) => id))
      const channels = await cache.list("channel", guildId)
      const gone = channels.filter((channel) => {
        if (!isThread(channel) || active.has(channel.id)) return false
        return !parentIds || parentIds.includes(parentOf(channel) ?? "")
      })
      await settle([
        ...gone.map(({ id }) => cache.delete("channel", id)),
        ...threads.map((thread) =>
          cache.set("channel", thread.id, { ...thread, guild_id: guildId }, guildId),
        ),
      ])
    },
  },
}
