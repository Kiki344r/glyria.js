import type { Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { GuildChannelManager } from "../managers/guildChannelManager.js"
import { MemberManager } from "../managers/memberManager.js"
import { RoleManager } from "../managers/roleManager.js"
import { path } from "../rest/path.js"
import type { Guild } from "./guild.js"
import { Structure } from "./structure.js"

/**
 * A guild known only by its ID. It can do everything that needs no data, without a request or a
 * cache. Call {@link GuildRef.fetch} to read its name and settings.
 * @example
 * client.on("messageCreate", async ({ message }) => {
 *   await message.guild?.members.addRole(message.author.id, roleId)
 * })
 */
export class GuildRef extends Structure {
  /**
   * @param client - Client that can act on the guild
   * @param id - ID of the guild
   */
  constructor(
    client: GlyriaClient,
    readonly id: Snowflake,
  ) {
    super(client)
  }

  /** Channels of the guild. */
  get channels(): GuildChannelManager {
    return new GuildChannelManager(this.client, this.id)
  }

  /** Members of the guild, and its bans. */
  get members(): MemberManager {
    return new MemberManager(this.client, this.id)
  }

  /** Roles of the guild. */
  get roles(): RoleManager {
    return new RoleManager(this.client, this.id)
  }

  /** Asks Discord for the current guild. */
  fetch(): Promise<Guild> {
    return this.client.guilds.fetch(this.id)
  }

  /** Makes the bot leave the guild. */
  async leave(): Promise<void> {
    await this.client.api.request({ method: "DELETE", path: path`/users/@me/guilds/${this.id}` })
  }
}
