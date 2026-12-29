import type { APIWebhook, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { path, withReason } from "../rest/path.js"
import type { RestRequest } from "../rest/rest.js"
import { Webhook } from "../structures/webhook.js"
import { WebhookRef } from "../structures/webhookRef.js"

/** A new webhook. */
export interface CreateWebhookOptions {
  /** 1 to 80 characters, without "discord" or "clyde". */
  name: string
  /** Avatar, as a data URI such as `data:image/png;base64,…`. */
  avatar?: string
}

/** Changes to a webhook. What is omitted does not change. */
export interface EditWebhookOptions {
  /** 1 to 80 characters, without "discord" or "clyde". */
  name?: string
  /** Avatar, as a data URI. `null` removes it. */
  avatar?: string | null
  /** Moves the webhook to another channel. */
  channelId?: Snowflake
}

/** Reads and creates webhooks. Discord sends no event with their content: they are never cached. */
export class WebhookManager {
  readonly #client: GlyriaClient

  /** @param client - Client that sends the requests */
  constructor(client: GlyriaClient) {
    this.#client = client
  }

  /**
   * Sends messages with the URL of a webhook, without any permission.
   * @param url - Link copied from the settings of the channel. Keep it private
   * @example
   * await client.webhooks.fromUrl(process.env.LOGS_WEBHOOK!).send("The bot is online")
   */
  fromUrl(url: string): WebhookRef {
    const match = /\/webhooks\/(\d+)\/([\w-]+)/.exec(url)
    // The URL is not repeated in the error, because it contains the token.
    if (match?.[1] && match[2]) return new WebhookRef(this.#client, match[1], match[2])
    throw new TypeError(
      "This is not the URL of a webhook. It looks like https://discord.com/api/webhooks/<id>/<token>.",
    )
  }

  /** Asks Discord for a webhook. */
  async fetch(id: Snowflake): Promise<Webhook> {
    return this.#request({ method: "GET", path: path`/webhooks/${id}` })
  }

  /** Asks Discord for the webhooks of a channel. */
  async fetchAll(channelId: Snowflake): Promise<Webhook[]> {
    const webhooks = await this.#client.api.request<APIWebhook[]>({
      method: "GET",
      path: path`/channels/${channelId}/webhooks`,
    })
    return webhooks.map((data) => new Webhook(this.#client, data))
  }

  /**
   * Creates a webhook in a channel.
   * @param reason - Shown in the audit log
   * @example
   * const webhook = await client.webhooks.create(channel.id, { name: "Logs" })
   * await webhook.send("Backup done")
   */
  async create(
    channelId: Snowflake,
    options: CreateWebhookOptions,
    reason?: string,
  ): Promise<Webhook> {
    return this.#request({
      method: "POST",
      path: path`/channels/${channelId}/webhooks`,
      body: { name: options.name, avatar: options.avatar },
      ...withReason(reason),
    })
  }

  /**
   * Changes a webhook.
   * @param reason - Shown in the audit log
   */
  async edit(id: Snowflake, changes: EditWebhookOptions, reason?: string): Promise<Webhook> {
    return this.#request({
      method: "PATCH",
      path: path`/webhooks/${id}`,
      body: { name: changes.name, avatar: changes.avatar, channel_id: changes.channelId },
      ...withReason(reason),
    })
  }

  /**
   * Deletes a webhook.
   * @param reason - Shown in the audit log
   */
  async delete(id: Snowflake, reason?: string): Promise<void> {
    await this.#client.api.request({
      method: "DELETE",
      path: path`/webhooks/${id}`,
      ...withReason(reason),
    })
  }

  async #request(request: RestRequest): Promise<Webhook> {
    return new Webhook(this.#client, await this.#client.api.request<APIWebhook>(request))
  }
}
