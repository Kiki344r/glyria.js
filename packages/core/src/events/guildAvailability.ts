import type {
  GatewayGuildCreateDispatchData,
  GatewayGuildDeleteDispatchData,
  GatewayReadyDispatchData,
  Snowflake,
} from "discord-api-types/v10"

/** Longer than the time events can wait while the bot restarts. */
const recentJoin = 60_000

interface ShardGuilds {
  /** Whether the shard sent the list of its guilds since the bot started. */
  readonly listed: boolean
  /** Guilds that will come back with `GUILD_CREATE`, and whether the bot has just joined them. */
  readonly expected: Map<Snowflake, boolean>
}

/** Tells a guild the bot joined from a guild that Discord finished loading. */
export class GuildAvailability {
  readonly #shards = new Map<number, ShardGuilds>()

  /** A session starts: every guild of the shard is about to be sent. */
  ready(shardId: number, { guilds }: GatewayReadyDispatchData): void {
    const expected = new Map(guilds.map(({ id }) => [id, false]))
    this.#shards.set(shardId, { listed: true, expected })
  }

  /**
   * A guild was sent.
   * @returns Whether the bot joined it, or `undefined` when it is down and will be sent again
   */
  created(shardId: number, guild: GatewayGuildCreateDispatchData): boolean | undefined {
    const { listed, expected } = this.#shard(shardId)
    // A guild missing from the list was joined since. Without a list, nothing can be said.
    const joined = expected.get(guild.id) ?? (listed || undefined)
    if (guild.unavailable) {
      if (joined !== undefined) expected.set(guild.id, joined)
      return undefined
    }
    expected.delete(guild.id)
    return joined ?? Date.now() - Date.parse(guild.joined_at) < recentJoin
  }

  /** The bot left a guild, or the guild is down. */
  deleted(shardId: number, { id, unavailable }: GatewayGuildDeleteDispatchData): void {
    const { expected } = this.#shard(shardId)
    if (unavailable) expected.set(id, expected.get(id) ?? false)
    else expected.delete(id)
  }

  #shard(shardId: number): ShardGuilds {
    const shard = this.#shards.get(shardId) ?? { listed: false, expected: new Map() }
    this.#shards.set(shardId, shard)
    return shard
  }
}
