import type { APIGuild, Snowflake } from "discord-api-types/v10"
import { path } from "../rest/path.js"
import { Guild } from "../structures/guild.js"
import { GuildRef } from "../structures/guildRef.js"
import { CacheView } from "./cacheView.js"
import { Manager } from "./manager.js"

/**
 * Reads guilds. There is no count: a bot with several shards only sees its own part.
 */
export class GuildManager extends Manager<Guild> {
  get cache(): CacheView<Guild> {
    return new CacheView({
      cache: this.client.cache,
      kind: "guild",
      create: (data) => new Guild(this.client, data),
    })
  }

  async fetch(id: Snowflake): Promise<Guild> {
    const data = await this.client.api.request<APIGuild>({
      method: "GET",
      path: path`/guilds/${id}`,
      query: { with_counts: true },
    })
    return new Guild(this.client, data)
  }

  /**
   * Acts on a guild from its ID, without reading it.
   * @example
   * await client.guilds.ref(guildId).members.ban(userId, "Spam")
   */
  ref(id: Snowflake): GuildRef {
    return new GuildRef(this.client, id)
  }
}
