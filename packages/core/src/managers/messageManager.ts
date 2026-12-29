import type { APIMessage, APIThreadChannel, APIUser, Snowflake } from "discord-api-types/v10"
import { MessageReferenceType } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { toEditMessageRequest, toMessageRequest } from "../messages/messageBody.js"
import type { EditMessageOptions, MessageOptions } from "../messages/messageOptions.js"
import { path, withReason } from "../rest/path.js"
import type { RestRequest } from "../rest/rest.js"
import { ThreadChannel } from "../structures/channels/threadChannel.js"
import type { EmojiInput } from "../structures/emoji.js"
import { toReactionEmoji } from "../structures/emoji.js"
import { createMessage, Message } from "../structures/message.js"
import { User } from "../structures/user.js"
import { CacheView } from "./cacheView.js"
import type { ThreadAutoArchiveMinutes } from "./channelOptions.js"
import { Manager } from "./manager.js"

/** Which messages to fetch. Use one of `before`, `after` and `around`. */
export interface FetchMessagesOptions {
  /** 1 to 100. Defaults to 50. */
  limit?: number
  /** Only messages older than this ID. */
  before?: Snowflake
  /** Only messages newer than this ID. */
  after?: Snowflake
  /** Messages on both sides of this ID. */
  around?: Snowflake
}

/** Which users to fetch from a reaction. */
export interface FetchReactionsOptions {
  /** 1 to 100. Defaults to 25. */
  limit?: number
  /** Only users whose ID is higher. Give the last ID of a page to get the next one. */
  after?: Snowflake
}

/** A thread started from a message. */
export interface StartThreadOptions {
  /** 1 to 100 characters. */
  name: string
  /** Minutes without activity before the thread closes. */
  autoArchiveMinutes?: ThreadAutoArchiveMinutes
  /** Seconds a member waits between two messages, 21,600 at most. */
  slowmodeSeconds?: number
}

/** Reads, sends and changes the messages of one channel. */
export class MessageManager extends Manager<Message> {
  /** ID of the guild, when it is known. */
  readonly guildId: Snowflake | undefined

  /**
   * @param client - Client that sends the requests
   * @param channelId - ID of the channel
   * @param guildId - ID of its guild. The API leaves it out of messages, so it is copied to them
   */
  constructor(
    client: GlyriaClient,
    readonly channelId: Snowflake,
    guildId?: Snowflake,
  ) {
    super(client)
    this.guildId = guildId
  }

  /** Messages of the channel already in the cache, as Discord sent them. */
  get cache(): CacheView<Message> {
    return new CacheView({
      cache: this.client.cache,
      kind: "message",
      ...(this.guildId !== undefined && { guildId: this.guildId }),
      create: (data) =>
        data.channel_id === this.channelId ? new Message(this.client, data) : undefined,
    })
  }

  fetch(id: Snowflake): Promise<Message> {
    return this.#request({ method: "GET", path: this.#path(id) })
  }

  /**
   * Asks Discord for several messages, newest first.
   * @example
   * const messages = await channel.messages.fetchPage({ limit: 100 })
   */
  async fetchPage({ limit, before, after, around }: FetchMessagesOptions = {}): Promise<Message[]> {
    const messages = await this.client.api.request<APIMessage[]>({
      method: "GET",
      path: path`/channels/${this.channelId}/messages`,
      query: { limit, before, after, around },
    })
    return messages.map((data) => this.#create(data))
  }

  /**
   * Sends a message.
   * @param message - Text, or a full set of options
   * @example
   * await channel.messages.send({ content: "Look!", files: [{ path: "./cat.png" }] })
   */
  async send(message: string | MessageOptions): Promise<Message> {
    return this.#request({
      method: "POST",
      path: path`/channels/${this.channelId}/messages`,
      ...(await toMessageRequest(message)),
    })
  }

  /** Shows that the bot is typing, for 10 seconds or until it sends a message. */
  async sendTyping(): Promise<void> {
    await this.client.api.request({
      method: "POST",
      path: path`/channels/${this.channelId}/typing`,
    })
  }

  /**
   * Edits a message of the bot.
   * @param changes - New text, or the options to change
   * @param currentFlags - Flags of the message. Discord wants them all when one changes
   */
  async edit(
    id: Snowflake,
    changes: string | EditMessageOptions,
    currentFlags?: number,
  ): Promise<Message> {
    return this.#request({
      method: "PATCH",
      path: this.#path(id),
      ...(await toEditMessageRequest(changes, currentFlags)),
    })
  }

  /** Deletes a message. */
  async delete(id: Snowflake): Promise<void> {
    await this.client.api.request({ method: "DELETE", path: this.#path(id) })
  }

  /**
   * Deletes several messages of a guild at once. Discord refuses the messages older than 2 weeks.
   * @param reason - Shown in the audit log
   */
  async deleteMany(ids: readonly Snowflake[], reason?: string): Promise<void> {
    const messages = [...new Set(ids)]
    for (let start = 0; start < messages.length; start += 100) {
      const batch = messages.slice(start, start + 100)
      const [only] = batch
      // Discord wants at least 2 messages in one request.
      if (batch.length === 1 && only !== undefined) await this.delete(only)
      else {
        await this.client.api.request({
          method: "POST",
          path: path`/channels/${this.channelId}/messages/bulk-delete`,
          body: { messages: batch },
          ...withReason(reason),
        })
      }
    }
  }

  /**
   * Copies a message to another channel.
   * @param channelId - Channel that receives the copy
   */
  async forward(id: Snowflake, channelId: Snowflake): Promise<Message> {
    const data = await this.client.api.request<APIMessage>({
      method: "POST",
      path: path`/channels/${channelId}/messages`,
      body: {
        message_reference: {
          type: MessageReferenceType.Forward,
          message_id: id,
          channel_id: this.channelId,
        },
      },
    })
    return new Message(this.client, data)
  }

  /** Adds a reaction of the bot. */
  async react(id: Snowflake, emoji: EmojiInput): Promise<void> {
    await this.client.api.request({
      method: "PUT",
      path: `${this.#path(id)}${path`/reactions/${toReactionEmoji(emoji)}/@me`}`,
    })
  }

  /**
   * Removes a reaction.
   * @param userId - Who reacted. Defaults to the bot
   */
  async removeReaction(id: Snowflake, emoji: EmojiInput, userId?: Snowflake): Promise<void> {
    const reaction = toReactionEmoji(emoji)
    const target =
      userId === undefined
        ? path`/reactions/${reaction}/@me`
        : path`/reactions/${reaction}/${userId}`
    await this.client.api.request({ method: "DELETE", path: `${this.#path(id)}${target}` })
  }

  /**
   * Removes every reaction.
   * @param emoji - Only remove the reactions with this emoji
   */
  async clearReactions(id: Snowflake, emoji?: EmojiInput): Promise<void> {
    const target = emoji === undefined ? "/reactions" : path`/reactions/${toReactionEmoji(emoji)}`
    await this.client.api.request({ method: "DELETE", path: `${this.#path(id)}${target}` })
  }

  /** Asks Discord for the users who reacted with an emoji. */
  async fetchReactions(
    id: Snowflake,
    emoji: EmojiInput,
    { limit, after }: FetchReactionsOptions = {},
  ): Promise<User[]> {
    const users = await this.client.api.request<APIUser[]>({
      method: "GET",
      path: `${this.#path(id)}${path`/reactions/${toReactionEmoji(emoji)}`}`,
      query: { limit, after },
    })
    return users.map((user) => new User(this.client, user))
  }

  /**
   * Pins a message.
   * @param reason - Shown in the audit log
   */
  async pin(id: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "PUT",
      path: path`/channels/${this.channelId}/messages/pins/${id}`,
      ...withReason(reason),
    })
  }

  /**
   * Unpins a message.
   * @param reason - Shown in the audit log
   */
  async unpin(id: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: path`/channels/${this.channelId}/messages/pins/${id}`,
      ...withReason(reason),
    })
  }

  /**
   * Starts a thread from a message. The thread gets the ID of the message.
   * @param options - Name of the thread, or a full set of options
   * @param reason - Shown in the audit log
   */
  async startThread(
    id: Snowflake,
    options: string | StartThreadOptions,
    reason?: string,
  ): Promise<ThreadChannel> {
    const { name, autoArchiveMinutes, slowmodeSeconds } =
      typeof options === "string" ? { name: options } : options
    const data = await this.client.api.request<APIThreadChannel>({
      method: "POST",
      path: `${this.#path(id)}/threads`,
      body: {
        name,
        auto_archive_duration: autoArchiveMinutes,
        rate_limit_per_user: slowmodeSeconds,
      },
      ...withReason(reason),
    })
    return new ThreadChannel(this.client, data as ThreadChannel["raw"])
  }

  /** Sends a message of an announcement channel to the servers that follow it. */
  publish(id: Snowflake): Promise<Message> {
    return this.#request({ method: "POST", path: `${this.#path(id)}/crosspost` })
  }

  #path(id: Snowflake): string {
    return path`/channels/${this.channelId}/messages/${id}`
  }

  async #request(request: RestRequest): Promise<Message> {
    return this.#create(await this.client.api.request<APIMessage>(request))
  }

  #create(data: APIMessage): Message {
    return createMessage(this.client, data, this.guildId)
  }
}
