import type { APIMessage, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { toEditMessageRequest, toMessageRequest } from "../messages/messageBody.js"
import type { EditMessageOptions, MessageOptions } from "../messages/messageOptions.js"
import { path } from "../rest/path.js"
import type { RestRequest } from "../rest/rest.js"
import type { Message } from "./message.js"
import { createMessage } from "./message.js"
import { Structure } from "./structure.js"

/** A message sent by a webhook. */
export interface WebhookMessageOptions extends Omit<MessageOptions, "replyTo" | "stickers"> {
  /** Name shown instead of the one of the webhook. */
  username?: string
  /** URL of the avatar shown instead of the one of the webhook. */
  avatarUrl?: string
  /** Thread of the channel that receives the message. */
  threadId?: Snowflake
  /** Creates a post with this name. Required in a forum channel, unless `threadId` is set. */
  threadName?: string
}

/** Where a message of a webhook is. */
export interface WebhookMessageLocation {
  /** Thread of the message, when it is in one. */
  threadId?: Snowflake
}

/** A webhook known by its ID and token, enough to send messages without any permission. */
export class WebhookRef extends Structure {
  readonly #secret: string | undefined
  readonly #guildId: Snowflake | undefined

  /**
   * @param client - Client that sends the messages
   * @param id - ID of the webhook
   * @param token - Token of the webhook. Whoever has it can send messages
   * @param guildId - Guild of the webhook. The API leaves it out of messages, so it is copied to them
   */
  constructor(
    client: GlyriaClient,
    readonly id: Snowflake,
    token: string | undefined,
    guildId?: Snowflake,
  ) {
    super(client)
    this.#secret = token
    this.#guildId = guildId
  }

  /**
   * Sends a message.
   * @param message - Text, or a full set of options
   * @example
   * const webhook = client.webhooks.fromUrl(process.env.LOGS_WEBHOOK!)
   * await webhook.send({ username: "Logs", content: "Backup done" })
   */
  async send(message: string | WebhookMessageOptions): Promise<Message> {
    const options = typeof message === "string" ? { content: message } : message
    const request = await toMessageRequest(options)
    const { username, avatarUrl, threadName, threadId } = options as WebhookMessageOptions
    return this.#request({
      ...request,
      method: "POST",
      path: path`/webhooks/${this.id}/${this.#token}`,
      query: {
        wait: true,
        thread_id: threadId,
        with_components: options.components ? true : undefined,
      },
      body: { ...request.body, username, avatar_url: avatarUrl, thread_name: threadName },
    })
  }

  /** Asks Discord for a message sent by the webhook. */
  fetchMessage(id: Snowflake, { threadId }: WebhookMessageLocation = {}): Promise<Message> {
    return this.#request({
      method: "GET",
      path: this.#messagePath(id),
      query: { thread_id: threadId },
    })
  }

  /**
   * Edits a message sent by the webhook.
   * @param changes - New text, or the options to change
   */
  async editMessage(
    id: Snowflake,
    changes: string | EditMessageOptions,
    { threadId }: WebhookMessageLocation = {},
  ): Promise<Message> {
    const request = await toEditMessageRequest(changes)
    return this.#request({
      ...request,
      method: "PATCH",
      path: this.#messagePath(id),
      query: { thread_id: threadId, with_components: request.body.components ? true : undefined },
    })
  }

  /** Deletes a message sent by the webhook. */
  async deleteMessage(id: Snowflake, { threadId }: WebhookMessageLocation = {}): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: this.#messagePath(id),
      query: { thread_id: threadId },
    })
  }

  get #token(): string {
    if (this.#secret !== undefined) return this.#secret
    throw new Error(
      `Webhook ${this.id} cannot send messages: Discord did not give its token. It follows a channel, or belongs to another application. Create your own with client.webhooks.create().`,
    )
  }

  #messagePath(id: Snowflake): string {
    // The first response to an interaction has a name instead of an ID.
    if (id === "@original") return path`/webhooks/${this.id}/${this.#token}/messages/@original`
    return path`/webhooks/${this.id}/${this.#token}/messages/${id}`
  }

  async #request(request: RestRequest): Promise<Message> {
    const data = await this.client.api.request<APIMessage>(request)
    return createMessage(this.client, data, this.#guildId)
  }
}
