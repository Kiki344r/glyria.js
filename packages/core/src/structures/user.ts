import type { APIUser, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { MessageOptions } from "../messages/messageOptions.js"
import type { ImageOptions } from "./image.js"
import { defaultAvatarUrl, imageUrl } from "./image.js"
import type { Message } from "./message.js"
import { Structure } from "./structure.js"

/** Discord user. */
export class User extends Structure {
  /**
   * @param client - Client that received the user
   * @param raw - Data sent by Discord
   */
  constructor(
    client: GlyriaClient,
    readonly raw: APIUser,
  ) {
    super(client)
  }

  get id(): Snowflake {
    return this.raw.id
  }

  /** Unique name. */
  get username(): string {
    return this.raw.username
  }

  /** Name shown in Discord: the display name, or the username. */
  get displayName(): string {
    return this.raw.global_name ?? this.raw.username
  }

  /** Whether the user is a bot. */
  get bot(): boolean {
    return this.raw.bot ?? false
  }

  /** Whether the user is an official account of Discord. */
  get system(): boolean {
    return this.raw.system ?? false
  }

  /** Color of the profile, as a number. Only known after {@link User.fetch}. */
  get accentColor(): number | undefined {
    return this.raw.accent_color ?? undefined
  }

  /** URL of the avatar, or of the default one when the user has none. */
  avatarUrl(options?: ImageOptions): string {
    const { id, avatar, discriminator } = this.raw
    if (avatar) return imageUrl(`avatars/${id}/${avatar}`, options)
    // Accounts with a discriminator have not moved to unique usernames yet.
    const legacy = Number(discriminator)
    return defaultAvatarUrl(legacy ? legacy % 5 : Number((BigInt(id) >> 22n) % 6n))
  }

  /** URL of the banner. Only known after {@link User.fetch}. */
  bannerUrl(options?: ImageOptions): string | undefined {
    return this.raw.banner ? imageUrl(`banners/${this.id}/${this.raw.banner}`, options) : undefined
  }

  /** Asks Discord for the complete and current user. */
  fetch(): Promise<User> {
    return this.client.users.fetch(this.id)
  }

  /**
   * Sends a direct message.
   * @param message - Text, or a full set of options
   * @throws {@link RestError} with code `50007` when the user refuses direct messages
   */
  send(message: string | MessageOptions): Promise<Message> {
    return this.client.users.send(this.id, message)
  }

  /** Text that mentions the user in a message. */
  toString(): string {
    return `<@${this.id}>`
  }
}
