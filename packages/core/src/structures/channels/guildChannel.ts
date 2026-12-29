import type { APIOverwrite, Snowflake } from "discord-api-types/v10"
import type { EditChannelOptions } from "../../managers/channelOptions.js"
import type { PermissionInput } from "../../permissions/permissions.js"
import { Permissions, toPermissionBitfield } from "../../permissions/permissions.js"
import { path, withReason } from "../../rest/path.js"
import type { GuildRef } from "../guildRef.js"
import { Channel } from "./channel.js"
import type { GuildChannelData } from "./channelData.js"

/** Permissions changed by a channel for one role or member. */
export interface PermissionOverwriteOptions {
  /** ID of the role or of the user. Use the ID of the guild for `@everyone`. */
  id: Snowflake
  /** Whether the ID is the one of a role or of a member. */
  type: "role" | "member"
  /** What the channel allows. Everything else is neither allowed nor denied. */
  allow?: PermissionInput
  /** What the channel denies. */
  deny?: PermissionInput
}

/** Converts permissions to the format Discord expects. */
export const toOverwrite = ({
  id,
  type,
  allow = [],
  deny = [],
}: PermissionOverwriteOptions): APIOverwrite => ({
  id,
  type: type === "role" ? 0 : 1,
  allow: toPermissionBitfield(allow),
  deny: toPermissionBitfield(deny),
})

/** Channel of a guild, except threads. */
export abstract class GuildChannel<
  Data extends GuildChannelData = GuildChannelData,
> extends Channel<Data> {
  /** ID of the guild. */
  get guildId(): Snowflake {
    return this.raw.guild_id
  }

  /** Guild of the channel, known by its ID. */
  get guild(): GuildRef {
    return this.client.guilds.ref(this.guildId)
  }

  get name(): string {
    return this.raw.name
  }

  /** ID of the category. */
  get parentId(): Snowflake | undefined {
    return this.raw.parent_id ?? undefined
  }

  /** Place in the list. */
  get position(): number {
    return this.raw.position
  }

  /** Whether the channel is age-restricted. */
  get nsfw(): boolean {
    return this.raw.nsfw ?? false
  }

  /** Permissions the channel changes, by role and member. */
  get permissionOverwrites(): readonly APIOverwrite[] {
    return this.raw.permission_overwrites ?? []
  }

  /** Link that opens the channel in Discord. */
  get url(): string {
    return `https://discord.com/channels/${this.guildId}/${this.id}`
  }

  /**
   * Changes the channel.
   * @param reason - Shown in the audit log
   * @example
   * await channel.edit({ name: "general", topic: null })
   */
  async edit(changes: EditChannelOptions, reason?: string): Promise<this> {
    return (await this.client.channels.edit(this.id, changes, reason)) as unknown as this
  }

  /**
   * Replaces what the channel changes for one role or member.
   * @param reason - Shown in the audit log
   * @example
   * await channel.setPermissions({ id: channel.guildId, type: "role", deny: ["SendMessages"] })
   */
  async setPermissions(overwrite: PermissionOverwriteOptions, reason?: string): Promise<void> {
    const { id, ...body } = toOverwrite(overwrite)
    await this.client.api.request({
      method: "PUT",
      path: path`/channels/${this.id}/permissions/${id}`,
      body,
      ...withReason(reason),
    })
  }

  /**
   * Removes what the channel changes for one role or member.
   * @param id - ID of the role or of the user
   * @param reason - Shown in the audit log
   */
  async clearPermissions(id: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: path`/channels/${this.id}/permissions/${id}`,
      ...withReason(reason),
    })
  }

  /**
   * Asks Discord what a member can do in the channel, with all their roles.
   * @example
   * const permissions = await channel.fetchPermissions(client.user.id)
   * if (!permissions.has("SendMessages")) return
   */
  async fetchPermissions(userId: Snowflake): Promise<Permissions> {
    const { permissions } = await this.client.api.request<{ permissions: string }>({
      method: "GET",
      path: path`/channels/${this.id}/permissions/member/${userId}`,
    })
    return new Permissions(permissions)
  }
}
