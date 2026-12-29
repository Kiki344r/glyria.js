import type {
  APIChannel,
  APIThreadChannel,
  RESTPatchAPIChannelJSONBody,
  Snowflake,
} from "discord-api-types/v10"
import { path, withReason } from "../rest/path.js"
import type { RestFile } from "../rest/rest.js"
import { ChannelRef } from "../structures/channels/channelRef.js"
import type { AnyChannel } from "../structures/channels/createChannel.js"
import { createChannel } from "../structures/channels/createChannel.js"
import { toOverwrite } from "../structures/channels/guildChannel.js"
import type { ThreadChannel } from "../structures/channels/threadChannel.js"
import { CacheView } from "./cacheView.js"
import type { EditChannelOptions, EditThreadOptions } from "./channelOptions.js"
import { Manager } from "./manager.js"

/** Converts changes to the format Discord expects. */
export const toChannelBody = (
  options: EditChannelOptions & EditThreadOptions,
): RESTPatchAPIChannelJSONBody => ({
  name: options.name,
  topic: options.topic,
  parent_id: options.parentId,
  position: options.position,
  nsfw: options.nsfw,
  rate_limit_per_user: options.slowmodeSeconds,
  bitrate: options.bitrate,
  user_limit: options.userLimit,
  permission_overwrites: options.permissionOverwrites?.map(toOverwrite),
  archived: options.archived,
  locked: options.locked,
  invitable: options.invitable,
  auto_archive_duration: options.autoArchiveMinutes,
  applied_tags: options.tagIds && [...options.tagIds],
})

/** Reads channels and threads, of guilds and direct messages. */
export class ChannelManager extends Manager<AnyChannel> {
  get cache(): CacheView<AnyChannel> {
    return new CacheView({
      cache: this.client.cache,
      kind: "channel",
      create: (data) => createChannel(this.client, data),
    })
  }

  async fetch(id: Snowflake): Promise<AnyChannel> {
    const data = await this.client.api.request<APIChannel>({
      method: "GET",
      path: path`/channels/${id}`,
    })
    return createChannel(this.client, data)
  }

  /**
   * Sends messages in a channel from its ID, without reading it.
   * @param guildId - Guild of the channel, given to the messages it returns
   * @example
   * await client.channels.ref(channelId).send("Hello")
   */
  ref(id: Snowflake, guildId?: Snowflake): ChannelRef {
    return new ChannelRef(this.client, id, guildId)
  }

  /**
   * Changes a channel or a thread.
   * @param reason - Shown in the audit log
   */
  async edit(
    id: Snowflake,
    changes: EditChannelOptions | EditThreadOptions,
    reason?: string,
  ): Promise<AnyChannel> {
    const data = await this.client.api.request<APIChannel>({
      method: "PATCH",
      path: path`/channels/${id}`,
      body: toChannelBody(changes),
      ...withReason(reason),
    })
    return createChannel(this.client, data)
  }

  /** @internal Shared by text channels and forums, whose bodies differ. */
  async createThread(
    id: Snowflake,
    body: object,
    reason?: string,
    files?: RestFile[],
  ): Promise<ThreadChannel> {
    const data = await this.client.api.request<APIThreadChannel>({
      method: "POST",
      path: path`/channels/${id}/threads`,
      body,
      ...(files && { files }),
      ...withReason(reason),
    })
    return createChannel(this.client, data as APIChannel) as ThreadChannel
  }
}
