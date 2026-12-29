import type { APIGuildMember, APIUser, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { BanOptions, EditMemberOptions } from "../managers/memberManager.js"
import type { MessageOptions } from "../messages/messageOptions.js"
import { Permissions } from "../permissions/permissions.js"
import type { GuildRef } from "./guildRef.js"
import type { ImageOptions } from "./image.js"
import { imageUrl } from "./image.js"
import type { Message } from "./message.js"
import { parseDate, Structure } from "./structure.js"
import { User } from "./user.js"

/**
 * Member as sent by Discord, always with its user. `permissions` is only there for the author of
 * an interaction, or for a member chosen in one.
 */
export type MemberData = Omit<APIGuildMember, "user" | "deaf" | "mute" | "flags"> &
  Partial<Pick<APIGuildMember, "deaf" | "mute" | "flags">> & {
    user: APIUser
    permissions?: string
  }

/** User inside a guild. Its ID is the ID of the user. */
export class Member extends Structure {
  /** ID of the guild. */
  readonly guildId: Snowflake
  #user: User | undefined

  /**
   * @param client - Client that received the member
   * @param guildId - Discord leaves it out of most members
   * @param raw - Data sent by Discord
   */
  constructor(
    client: GlyriaClient,
    guildId: Snowflake,
    readonly raw: MemberData,
  ) {
    super(client)
    this.guildId = guildId
  }

  get id(): Snowflake {
    return this.raw.user.id
  }

  /** The user behind the member. */
  get user(): User {
    return (this.#user ??= new User(this.client, this.raw.user))
  }

  /** Guild of the member, known by its ID. */
  get guild(): GuildRef {
    return this.client.guilds.ref(this.guildId)
  }

  /** Name chosen for this guild only. */
  get nickname(): string | undefined {
    return this.raw.nick ?? undefined
  }

  /** Name shown in this guild. */
  get displayName(): string {
    return this.nickname ?? this.user.displayName
  }

  /** IDs of the roles, without `@everyone`. */
  get roleIds(): readonly Snowflake[] {
    return this.raw.roles
  }

  /** When the member joined. `undefined` for a guest invited in a voice channel. */
  get joinedAt(): Date | undefined {
    return parseDate(this.raw.joined_at)
  }

  /** Since when the member boosts the guild. */
  get boostingSince(): Date | undefined {
    return parseDate(this.raw.premium_since)
  }

  /** When the timeout ends. `undefined` when the member is not timed out. */
  get timedOutUntil(): Date | undefined {
    const until = parseDate(this.raw.communication_disabled_until)
    return until && until.getTime() > Date.now() ? until : undefined
  }

  /** Whether the member still has to accept the rules of the guild. */
  get pending(): boolean {
    return this.raw.pending ?? false
  }

  /**
   * Permissions in the channel of the interaction. `undefined` for a member that does not come
   * from an interaction: use {@link Member.fetchPermissions}.
   */
  get permissions(): Permissions | undefined {
    return this.raw.permissions === undefined ? undefined : new Permissions(this.raw.permissions)
  }

  /** URL of the avatar used in this guild, or of the avatar of the user. */
  avatarUrl(options?: ImageOptions): string {
    const { avatar } = this.raw
    if (!avatar) return this.user.avatarUrl(options)
    return imageUrl(`guilds/${this.guildId}/users/${this.id}/avatars/${avatar}`, options)
  }

  /** Whether the member has a role. */
  hasRole(roleId: Snowflake): boolean {
    return this.raw.roles.includes(roleId)
  }

  /** Asks Discord for the current member. */
  fetch(): Promise<Member> {
    return this.guild.members.fetch(this.id)
  }

  /** Asks Discord for the permissions in the guild. Channels can change them. */
  fetchPermissions(): Promise<Permissions> {
    return this.guild.members.fetchPermissions(this.id)
  }

  /**
   * Sends a direct message.
   * @param message - Text, or a full set of options
   */
  send(message: string | MessageOptions): Promise<Message> {
    return this.user.send(message)
  }

  /**
   * Changes the member.
   * @param reason - Shown in the audit log
   */
  edit(changes: EditMemberOptions, reason?: string): Promise<Member> {
    return this.guild.members.edit(this.id, changes, reason)
  }

  /**
   * Bans the member.
   * @param options - Reason shown in the audit log, or a full set of options
   * @example
   * await member.ban({ reason: "Spam", deleteMessageSeconds: 3600 })
   */
  ban(options?: string | BanOptions): Promise<void> {
    return this.guild.members.ban(this.id, options)
  }

  /**
   * Removes the member from the guild. They can join again with an invite.
   * @param reason - Shown in the audit log
   */
  kick(reason?: string): Promise<void> {
    return this.guild.members.kick(this.id, reason)
  }

  /**
   * Stops the member from talking for some time.
   * @param duration - Milliseconds, 28 days at most. `null` ends the timeout now
   * @param reason - Shown in the audit log
   * @example
   * await member.timeout(10 * 60_000, "Spam") // 10 minutes
   */
  timeout(duration: number | null, reason?: string): Promise<Member> {
    return this.guild.members.timeout(this.id, duration, reason)
  }

  /**
   * Gives a role.
   * @param reason - Shown in the audit log
   */
  addRole(roleId: Snowflake, reason?: string): Promise<void> {
    return this.guild.members.addRole(this.id, roleId, reason)
  }

  /**
   * Takes a role back.
   * @param reason - Shown in the audit log
   */
  removeRole(roleId: Snowflake, reason?: string): Promise<void> {
    return this.guild.members.removeRole(this.id, roleId, reason)
  }

  /** Text that mentions the member in a message. */
  toString(): string {
    return `<@${this.id}>`
  }
}
