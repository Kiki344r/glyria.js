import type { APIGuild, GuildFeature, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { ChannelRef } from "./channels/channelRef.js"
import { Emoji } from "./emoji.js"
import { GuildRef } from "./guildRef.js"
import type { ImageOptions } from "./image.js"
import { imageUrl } from "./image.js"
import { parseDate } from "./structure.js"

/** Guild as sent by Discord. */
export type GuildData = APIGuild & {
  /** When the bot joined. Only sent by the gateway. */
  joined_at?: string
  /** Exact number of members, only sent when the guild becomes available. */
  member_count?: number
}

/** Discord server. */
export class Guild extends GuildRef {
  /**
   * @param client - Client that received the guild
   * @param raw - Data sent by Discord
   */
  constructor(
    client: GlyriaClient,
    readonly raw: GuildData,
  ) {
    super(client, raw.id)
  }

  get name(): string {
    return this.raw.name
  }

  /** ID of the owner. */
  get ownerId(): Snowflake {
    return this.raw.owner_id
  }

  get description(): string | undefined {
    return this.raw.description ?? undefined
  }

  /** What is enabled in the guild, such as `COMMUNITY`. */
  get features(): readonly GuildFeature[] {
    return this.raw.features
  }

  /**
   * Number of members: exact in `guildCreate`, approximate after `guilds.fetch()`. `undefined`
   * from the cache, where it would be wrong as soon as someone joins or leaves.
   */
  get memberCount(): number | undefined {
    return this.raw.member_count ?? this.raw.approximate_member_count
  }

  /** Number of boosts. */
  get boostCount(): number {
    return this.raw.premium_subscription_count ?? 0
  }

  /** When the bot joined. `undefined` after `guilds.fetch()`, which does not return it. */
  get joinedAt(): Date | undefined {
    return parseDate(this.raw.joined_at)
  }

  /** Custom emojis. */
  get emojis(): Emoji[] {
    return this.raw.emojis.map((emoji) => new Emoji(emoji))
  }

  /** Channel where Discord welcomes members, a good place for a first message. */
  get systemChannel(): ChannelRef | undefined {
    const id = this.raw.system_channel_id
    return id ? this.client.channels.ref(id, this.id) : undefined
  }

  /** URL of the icon. */
  iconUrl(options?: ImageOptions): string | undefined {
    return this.raw.icon ? imageUrl(`icons/${this.id}/${this.raw.icon}`, options) : undefined
  }

  /** URL of the banner. */
  bannerUrl(options?: ImageOptions): string | undefined {
    return this.raw.banner ? imageUrl(`banners/${this.id}/${this.raw.banner}`, options) : undefined
  }

  /** URL of the image shown behind invites. */
  splashUrl(options?: ImageOptions): string | undefined {
    return this.raw.splash ? imageUrl(`splashes/${this.id}/${this.raw.splash}`, options) : undefined
  }

  /** Name of the guild. */
  toString(): string {
    return this.name
  }
}
