import type { APIChannel, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { path, withReason } from "../rest/path.js"
import type { GuildBasedChannel } from "../structures/channels/createChannel.js"
import { createChannel } from "../structures/channels/createChannel.js"
import type { ThreadChannel } from "../structures/channels/threadChannel.js"
import { CacheView } from "./cacheView.js"
import { toChannelBody } from "./channelManager.js"
import type { CreateChannelOptions, CreatedChannels } from "./channelOptions.js"
import { channelTypes } from "./channelOptions.js"
import { Manager } from "./manager.js"

/** Reads and creates the channels of one guild. */
export class GuildChannelManager extends Manager<GuildBasedChannel> {
  /**
   * @param client - Client that sends the requests
   * @param guildId - ID of the guild
   */
  constructor(
    client: GlyriaClient,
    readonly guildId: Snowflake,
  ) {
    super(client)
  }

  /** Channels and active threads already in the cache. */
  get cache(): CacheView<GuildBasedChannel> {
    return new CacheView({
      cache: this.client.cache,
      kind: "channel",
      guildId: this.guildId,
      create: (data) => this.#own(data),
    })
  }

  /**
   * Asks Discord for a channel, and never reads the cache.
   * @throws When the channel belongs to another guild
   */
  async fetch(id: Snowflake): Promise<GuildBasedChannel> {
    const data = await this.client.api.request<APIChannel>({
      method: "GET",
      path: path`/channels/${id}`,
    })
    const channel = this.#own(data)
    if (channel) return channel
    throw new Error(`Channel ${id} is not in guild ${this.guildId}.`)
  }

  /** Asks Discord for every channel the bot can see, without threads. */
  async fetchAll(): Promise<GuildBasedChannel[]> {
    const channels = await this.client.api.request<APIChannel[]>({
      method: "GET",
      path: path`/guilds/${this.guildId}/channels`,
    })
    return channels.map((data) => this.#create(data))
  }

  /** Asks Discord for every active thread the bot can see. */
  async fetchActiveThreads(): Promise<ThreadChannel[]> {
    const { threads } = await this.client.api.request<{ threads: APIChannel[] }>({
      method: "GET",
      path: path`/guilds/${this.guildId}/threads/active`,
    })
    return threads.map((data) => this.#create(data) as ThreadChannel)
  }

  /**
   * Creates a channel.
   * @param reason - Shown in the audit log
   * @example
   * const channel = await guild.channels.create({ name: "general", type: "voice" })
   */
  async create<Kind extends keyof CreatedChannels = "text">(
    options: CreateChannelOptions<Kind>,
    reason?: string,
  ): Promise<CreatedChannels[Kind]> {
    const data = await this.client.api.request<APIChannel>({
      method: "POST",
      path: path`/guilds/${this.guildId}/channels`,
      body: { ...toChannelBody(options), type: channelTypes[options.type ?? "text"] },
      ...withReason(reason),
    })
    return this.#create(data) as CreatedChannels[Kind]
  }

  #create(data: APIChannel): GuildBasedChannel {
    return createChannel(this.client, data, this.guildId) as GuildBasedChannel
  }

  #own(data: APIChannel): GuildBasedChannel | undefined {
    const belongs = "guild_id" in data && data.guild_id === this.guildId
    return belongs ? this.#create(data) : undefined
  }
}
