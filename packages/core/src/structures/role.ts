import type { APIRole, Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { RoleOptions } from "../managers/roleManager.js"
import { Permissions } from "../permissions/permissions.js"
import type { GuildRef } from "./guildRef.js"
import type { ImageOptions } from "./image.js"
import { imageUrl } from "./image.js"
import { Structure } from "./structure.js"

/** Role of a guild. */
export class Role extends Structure {
  /** ID of the guild. */
  readonly guildId: Snowflake

  /**
   * @param client - Client that received the role
   * @param guildId - Discord leaves it out of the role
   * @param raw - Data sent by Discord
   */
  constructor(
    client: GlyriaClient,
    guildId: Snowflake,
    readonly raw: APIRole,
  ) {
    super(client)
    this.guildId = guildId
  }

  get id(): Snowflake {
    return this.raw.id
  }

  /** Guild of the role, known by its ID. */
  get guild(): GuildRef {
    return this.client.guilds.ref(this.guildId)
  }

  get name(): string {
    return this.raw.name
  }

  /** Main color, as a number. `0` when the role has no color. */
  get color(): number {
    return this.raw.colors?.primary_color ?? this.raw.color
  }

  /** Place in the list. A higher role can act on the lower ones. */
  get position(): number {
    return this.raw.position
  }

  /** What the role allows in the guild. Channels can change it. */
  get permissions(): Permissions {
    return new Permissions(this.raw.permissions)
  }

  /** Whether members are grouped under this role in the list. */
  get hoisted(): boolean {
    return this.raw.hoist
  }

  /** Whether everyone can mention the role. */
  get mentionable(): boolean {
    return this.raw.mentionable
  }

  /** Whether the role belongs to a bot or an integration. Nobody can give it. */
  get managed(): boolean {
    return this.raw.managed
  }

  /** Whether this is the `@everyone` role. */
  get everyone(): boolean {
    return this.id === this.guildId
  }

  /** URL of the icon. */
  iconUrl(options?: ImageOptions): string | undefined {
    return this.raw.icon ? imageUrl(`role-icons/${this.id}/${this.raw.icon}`, options) : undefined
  }

  /**
   * Changes the role.
   * @param reason - Shown in the audit log
   */
  edit(changes: RoleOptions, reason?: string): Promise<Role> {
    return this.guild.roles.edit(this.id, changes, reason)
  }

  /**
   * Deletes the role.
   * @param reason - Shown in the audit log
   */
  delete(reason?: string): Promise<void> {
    return this.guild.roles.delete(this.id, reason)
  }

  /** Text that mentions the role in a message. */
  toString(): string {
    return this.everyone ? "@everyone" : `<@&${this.id}>`
  }
}
