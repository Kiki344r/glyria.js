import type { APIWebhook, Snowflake, WebhookType } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { EditWebhookOptions } from "../managers/webhookManager.js"
import type { ImageOptions } from "./image.js"
import { defaultAvatarUrl, imageUrl } from "./image.js"
import { omit } from "./omit.js"
import { User } from "./user.js"
import { WebhookRef } from "./webhookRef.js"

/** Webhook as sent by Discord, without its token so that printing it is safe. */
export type WebhookData = Omit<APIWebhook, "token" | "url">

/** Sends messages in a channel under its own name. */
export class Webhook extends WebhookRef {
  /** Data sent by Discord. */
  readonly raw: WebhookData

  /**
   * @param client - Client that received the webhook
   * @param data - Data sent by Discord
   */
  constructor(client: GlyriaClient, data: APIWebhook) {
    super(client, data.id, data.token, data.guild_id ?? undefined)
    this.raw = omit(data, ["token", "url"])
  }

  /** `Incoming` for a webhook that can send messages. */
  get type(): WebhookType {
    return this.raw.type
  }

  get name(): string | undefined {
    return this.raw.name ?? undefined
  }

  /** ID of the channel that receives the messages. */
  get channelId(): Snowflake | undefined {
    return this.raw.channel_id ?? undefined
  }

  get guildId(): Snowflake | undefined {
    return this.raw.guild_id ?? undefined
  }

  /** User who created the webhook. */
  get creator(): User | undefined {
    return this.raw.user && new User(this.client, this.raw.user)
  }

  /** URL of the avatar, or of the default one. */
  avatarUrl(options?: ImageOptions): string {
    const { id, avatar } = this.raw
    return avatar ? imageUrl(`avatars/${id}/${avatar}`, options) : defaultAvatarUrl(0)
  }

  /**
   * Changes the webhook.
   * @param reason - Shown in the audit log
   */
  edit(changes: EditWebhookOptions, reason?: string): Promise<Webhook> {
    return this.client.webhooks.edit(this.id, changes, reason)
  }

  /**
   * Deletes the webhook.
   * @param reason - Shown in the audit log
   */
  delete(reason?: string): Promise<void> {
    return this.client.webhooks.delete(this.id, reason)
  }
}
