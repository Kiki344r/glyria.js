import type { APIRole, RESTPatchAPIGuildRoleJSONBody, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { PermissionInput } from "../permissions/permissions.js"
import { toPermissionBitfield } from "../permissions/permissions.js"
import { path, withReason } from "../rest/path.js"
import { Role } from "../structures/role.js"
import { CacheView } from "./cacheView.js"
import { Manager } from "./manager.js"

/** Settings of a role. */
export interface RoleOptions {
  /** 100 characters at most. */
  name?: string
  /** Main color, such as `0xff0000`. `0` for no color. */
  color?: number
  /** What the role allows. The bot can only give permissions it has. */
  permissions?: PermissionInput
  /** Whether members are grouped under this role in the list. */
  hoisted?: boolean
  /** Whether everyone can mention the role. */
  mentionable?: boolean
}

const toRoleBody = (options: RoleOptions): RESTPatchAPIGuildRoleJSONBody => ({
  name: options.name,
  colors:
    options.color === undefined
      ? undefined
      : { primary_color: options.color, secondary_color: null, tertiary_color: null },
  permissions: options.permissions && toPermissionBitfield(options.permissions),
  hoist: options.hoisted,
  mentionable: options.mentionable,
})

/** Reads and changes the roles of one guild. */
export class RoleManager extends Manager<Role> {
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

  get cache(): CacheView<Role> {
    return new CacheView({
      cache: this.client.cache,
      kind: "role",
      guildId: this.guildId,
      create: (data) => this.#create(data),
    })
  }

  async fetch(id: Snowflake): Promise<Role> {
    return this.#create(
      await this.client.api.request<APIRole>({
        method: "GET",
        path: path`/guilds/${this.guildId}/roles/${id}`,
      }),
    )
  }

  /** Asks Discord for every role, `@everyone` included. */
  async fetchAll(): Promise<Role[]> {
    const roles = await this.client.api.request<APIRole[]>({
      method: "GET",
      path: path`/guilds/${this.guildId}/roles`,
    })
    return roles.map((data) => this.#create(data))
  }

  /**
   * Creates a role.
   * @param reason - Shown in the audit log
   * @example
   * await guild.roles.create({ name: "Moderator", permissions: ["ModerateMembers"] })
   */
  async create(options: RoleOptions, reason?: string): Promise<Role> {
    return this.#create(
      await this.client.api.request<APIRole>({
        method: "POST",
        path: path`/guilds/${this.guildId}/roles`,
        body: toRoleBody(options),
        ...withReason(reason),
      }),
    )
  }

  /**
   * Changes a role.
   * @param reason - Shown in the audit log
   */
  async edit(id: Snowflake, changes: RoleOptions, reason?: string): Promise<Role> {
    return this.#create(
      await this.client.api.request<APIRole>({
        method: "PATCH",
        path: path`/guilds/${this.guildId}/roles/${id}`,
        body: toRoleBody(changes),
        ...withReason(reason),
      }),
    )
  }

  /**
   * Deletes a role.
   * @param reason - Shown in the audit log
   */
  async delete(id: Snowflake, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: path`/guilds/${this.guildId}/roles/${id}`,
      ...withReason(reason),
    })
  }

  #create(data: APIRole): Role {
    return new Role(this.client, this.guildId, data)
  }
}
