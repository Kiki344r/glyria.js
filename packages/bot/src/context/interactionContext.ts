import type { ChannelRef, GlyriaClient, GuildRef, Rest, Store } from "@glyria/core"
import { Member, Permissions, User } from "@glyria/core"
import type { APIInteraction, LocaleString, Snowflake } from "discord-api-types/v10"
import type { ResolvedData } from "./resolvedObjects.js"
import { ResolvedObjects } from "./resolvedObjects.js"
import type { ContextInit } from "./route.js"

/** `Value`, or also `undefined` when the interaction can come from a direct message. */
export type InGuildOnly<InGuild extends boolean, Value> = InGuild extends true
  ? Value
  : Value | undefined

/**
 * What every handler of an interaction knows.
 * @typeParam InGuild - `true` after `setGuildOnly()`: `guild`, `guildId` and `member` always exist
 */
export abstract class InteractionContext<InGuild extends boolean = boolean> {
  // Private, so that printing a context shows neither the client nor the token of the interaction.
  readonly #init: ContextInit
  #user: User | undefined
  #member: Member | undefined

  /** @internal */
  constructor(init: ContextInit) {
    this.#init = init
  }

  /** Client that received the interaction. */
  get client(): GlyriaClient {
    return this.#init.client
  }

  /** Raw access to the Discord API, for everything Glyria does not cover yet. */
  get api(): Rest {
    return this.client.api
  }

  /** State of the bot. Use it instead of variables, which are lost when the bot restarts. */
  get store(): Store {
    return this.client.store
  }

  /** Interaction as sent by Discord. */
  get interaction(): APIInteraction {
    return this.#init.interaction as APIInteraction
  }

  /** Shard that received the interaction. */
  get shardId(): number {
    return this.#init.shardId
  }

  /** User who used the command or the component. */
  get user(): User {
    return (this.#user ??= new User(
      this.client,
      // One of them is always there: `member` in a guild, `user` elsewhere.
      (this.interaction.member?.user ?? this.interaction.user)!,
    ))
  }

  /** The user as a member of the guild, with its permissions. `undefined` in a direct message. */
  get member(): InGuildOnly<InGuild, Member> {
    const { member, guild_id: guildId } = this.interaction
    if (member && guildId) this.#member ??= new Member(this.client, guildId, member)
    return this.#member as InGuildOnly<InGuild, Member>
  }

  /** ID of the guild. `undefined` in a direct message. */
  get guildId(): InGuildOnly<InGuild, Snowflake> {
    return this.interaction.guild_id as InGuildOnly<InGuild, Snowflake>
  }

  /**
   * Guild where it happened, known by its ID. `undefined` in a direct message. Call `fetch()` on it
   * to read its name and settings.
   */
  get guild(): InGuildOnly<InGuild, GuildRef> {
    const { guildId } = this
    const guild = guildId === undefined ? undefined : this.client.guilds.ref(guildId)
    return guild as InGuildOnly<InGuild, GuildRef>
  }

  /** ID of the channel. */
  get channelId(): Snowflake {
    return this.interaction.channel?.id ?? this.interaction.channel_id ?? ""
  }

  /** Channel where it happened, known by its ID. */
  get channel(): ChannelRef {
    return this.client.channels.ref(this.channelId, this.guildId)
  }

  /** Language of the user in Discord, such as `fr` or `en-US`. */
  get locale(): LocaleString {
    return (this.interaction as { locale: LocaleString }).locale
  }

  /** When the user did it. */
  get createdAt(): Date {
    // Discord IDs contain their date, in milliseconds since 2015.
    return new Date(Number(BigInt(this.interaction.id) >> 22n) + 1_420_070_400_000)
  }

  /** What the bot can do in this channel. */
  get botPermissions(): Permissions {
    return new Permissions(this.interaction.app_permissions)
  }

  /**
   * Finds a user chosen in the interaction as a member of the guild, without asking Discord.
   * @returns `undefined` when the user is not in the guild, or was not chosen in this interaction
   * @example
   * const { user } = ctx.options
   * const member = ctx.memberOf(user)
   * if (!member) return ctx.error("This user is not in the server.")
   * await member.timeout(60_000)
   */
  memberOf(user: User): Member | undefined {
    if (user.id === this.user.id) return this.member
    const { resolved } = (this.interaction.data ?? {}) as { resolved?: ResolvedData }
    return new ResolvedObjects(this.client, this.guildId, resolved).member(user.id)
  }
}
