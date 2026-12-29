import type { APIBan, RESTPatchAPIGuildMemberJSONBody, Snowflake } from "discord-api-types/v10"
import { memberCacheId } from "../cache/cache.js"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { Permissions } from "../permissions/permissions.js"
import { path, withReason } from "../rest/path.js"
import type { MemberData } from "../structures/member.js"
import { Member } from "../structures/member.js"
import { User } from "../structures/user.js"
import { CacheView } from "./cacheView.js"
import { Manager } from "./manager.js"

/** Settings of a ban. */
export interface BanOptions {
  /** Shown in the audit log. */
  reason?: string
  /** Also deletes the messages of the last seconds, 604,800 at most (7 days). */
  deleteMessageSeconds?: number
}

/** A banned user. */
export interface Ban {
  readonly user: User
  readonly reason: string | undefined
}

/** Changes to a member. What is omitted does not change. */
export interface EditMemberOptions {
  /** `null` removes the nickname. */
  nickname?: string | null
  /** Replaces every role. */
  roleIds?: readonly Snowflake[]
  /** Moves the member to a voice channel. `null` disconnects them. */
  voiceChannelId?: Snowflake | null
  /** Mutes the member in voice channels. Fails when they are in none. */
  muted?: boolean
  /** Deafens the member in voice channels. Fails when they are in none. */
  deafened?: boolean
}

/** Which members to fetch. */
export interface FetchMembersOptions {
  /** 1 to 1,000. Defaults to 1,000. */
  limit?: number
  /** Only members whose ID is higher. Give the last ID of a page to get the next one. */
  after?: Snowflake
}

const maxTimeout = 28 * 24 * 60 * 60_000

/** Reads and moderates the members of one guild. */
export class MemberManager extends Manager<Member> {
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

  /**
   * Members already in the cache. Only the bot itself without the `GuildMembers` intent, because
   * the others could not be kept up to date.
   */
  get cache(): CacheView<Member> {
    return new CacheView({
      cache: this.client.cache,
      kind: "member",
      guildId: this.guildId,
      toKey: (id) => memberCacheId(this.guildId, id),
      create: (data) => this.#create(data as MemberData),
    })
  }

  /** @param id - ID of the user */
  async fetch(id: Snowflake): Promise<Member> {
    return this.#create(
      await this.client.api.request<MemberData>({ method: "GET", path: this.#path(id) }),
    )
  }

  /**
   * Asks Discord for a page of members. Needs the `GuildMembers` intent to be enabled in the
   * Developer Portal.
   */
  async fetchPage({ limit = 1000, after }: FetchMembersOptions = {}): Promise<Member[]> {
    const members = await this.client.api.request<MemberData[]>({
      method: "GET",
      path: path`/guilds/${this.guildId}/members`,
      query: { limit, after },
    })
    return members.map((data) => this.#create(data))
  }

  /**
   * Asks Discord for the members whose username or nickname starts with a text.
   * @param limit - 1 to 1,000
   */
  async search(query: string, limit: number = 100): Promise<Member[]> {
    const members = await this.client.api.request<MemberData[]>({
      method: "GET",
      path: path`/guilds/${this.guildId}/members/search`,
      query: { query, limit },
    })
    return members.map((data) => this.#create(data))
  }

  /** Asks Discord for the permissions of a member in the guild. Channels can change them. */
  async fetchPermissions(userId: Snowflake): Promise<Permissions> {
    const { permissions } = await this.client.api.request<{ permissions: string }>({
      method: "GET",
      path: path`/guilds/${this.guildId}/permissions/member/${userId}`,
    })
    return new Permissions(permissions)
  }

  /**
   * Changes a member.
   * @param reason - Shown in the audit log
   */
  edit(userId: Snowflake, changes: EditMemberOptions, reason?: string): Promise<Member> {
    const body: RESTPatchAPIGuildMemberJSONBody = {
      nick: changes.nickname,
      roles: changes.roleIds && [...changes.roleIds],
      channel_id: changes.voiceChannelId,
      mute: changes.muted,
      deaf: changes.deafened,
    }
    return this.#patch(this.#path(userId), body, reason)
  }

  /**
   * Changes the nickname of the bot in this guild.
   * @param nickname - `null` removes it
   * @param reason - Shown in the audit log
   */
  setOwnNickname(nickname: string | null, reason?: string): Promise<Member> {
    return this.#patch(path`/guilds/${this.guildId}/members/@me`, { nick: nickname }, reason)
  }

  /**
   * Stops a member from talking for some time.
   * @param duration - Milliseconds, 28 days at most. `null` ends the timeout now
   * @param reason - Shown in the audit log
   */
  async timeout(userId: Snowflake, duration: number | null, reason?: string): Promise<Member> {
    if (duration !== null && !(duration > 0 && duration <= maxTimeout)) {
      throw new RangeError(
        `A timeout must last between 1 millisecond and 28 days (${maxTimeout} ms), not ${duration} ms. Pass \`null\` to end it.`,
      )
    }
    const until = duration === null ? null : new Date(Date.now() + duration).toISOString()
    return this.#patch(this.#path(userId), { communication_disabled_until: until }, reason)
  }

  /**
   * Gives a role.
   * @param reason - Shown in the audit log
   */
  async addRole(userId: Snowflake, roleId: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "PUT",
      path: path`/guilds/${this.guildId}/members/${userId}/roles/${roleId}`,
      ...withReason(reason),
    })
  }

  /**
   * Takes a role back.
   * @param reason - Shown in the audit log
   */
  async removeRole(userId: Snowflake, roleId: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: path`/guilds/${this.guildId}/members/${userId}/roles/${roleId}`,
      ...withReason(reason),
    })
  }

  /**
   * Removes a member from the guild. They can join again with an invite.
   * @param reason - Shown in the audit log
   */
  async kick(userId: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: this.#path(userId),
      ...withReason(reason),
    })
  }

  /**
   * Bans a user, even if they are not in the guild.
   * @param options - Reason shown in the audit log, or a full set of options
   */
  async ban(userId: Snowflake, options: string | BanOptions = {}): Promise<void> {
    const { reason, deleteMessageSeconds } =
      typeof options === "string" ? { reason: options } : options
    await this.client.api.request({
      method: "PUT",
      path: path`/guilds/${this.guildId}/bans/${userId}`,
      body: { delete_message_seconds: deleteMessageSeconds },
      ...withReason(reason),
    })
  }

  /**
   * Lets a banned user join again.
   * @param reason - Shown in the audit log
   */
  async unban(userId: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: path`/guilds/${this.guildId}/bans/${userId}`,
      ...withReason(reason),
    })
  }

  /**
   * Asks Discord for the ban of a user.
   * @throws {@link RestError} with status `404` when the user is not banned
   */
  async fetchBan(userId: Snowflake): Promise<Ban> {
    const { user, reason } = await this.client.api.request<APIBan>({
      method: "GET",
      path: path`/guilds/${this.guildId}/bans/${userId}`,
    })
    return { user: new User(this.client, user), reason: reason ?? undefined }
  }

  #path(userId: Snowflake): string {
    return path`/guilds/${this.guildId}/members/${userId}`
  }

  async #patch(
    target: string,
    body: RESTPatchAPIGuildMemberJSONBody,
    reason: string | undefined,
  ): Promise<Member> {
    const data = await this.client.api.request<MemberData>({
      method: "PATCH",
      path: target,
      body,
      ...withReason(reason),
    })
    return this.#create(data)
  }

  #create(data: MemberData): Member {
    return new Member(this.client, this.guildId, data)
  }
}
