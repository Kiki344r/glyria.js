import type { Snowflake } from "discord-api-types/v10"
import type { Cache, CacheEntries, CacheKind } from "../cache/cache.js"

/** How a {@link CacheView} finds and builds its objects. */
export interface CacheViewOptions<Kind extends CacheKind, Item> {
  cache: Cache | undefined
  kind: Kind
  /** Only reads the objects of this guild. */
  guildId?: Snowflake
  /** Converts an ID to the one used by the cache. */
  toKey?(id: Snowflake): string
  /** Builds the object. `undefined` hides it, because it does not belong to this view. */
  create(data: CacheEntries[Kind]): Item | undefined
}

/**
 * Reads objects from the cache, and never calls Discord. Without a cache, it is always empty.
 * @example
 * const guild = (await client.guilds.cache.get(id)) ?? (await client.guilds.fetch(id))
 */
export class CacheView<Item, Kind extends CacheKind = CacheKind> {
  readonly #options: CacheViewOptions<Kind, Item>

  constructor(options: CacheViewOptions<Kind, Item>) {
    this.#options = options
  }

  /**
   * Reads an object from the cache.
   * @param id - ID of the object
   * @returns `undefined` when the object is not cached, or when the bot has no cache
   */
  async get(id: Snowflake): Promise<Item | undefined> {
    const { cache, kind, toKey, create } = this.#options
    const data = await cache?.get(kind, toKey ? toKey(id) : id)
    return data && create(data)
  }

  /**
   * Reads every cached object. Objects that are not cached are missing: this is not the complete
   * list known by Discord.
   */
  async list(): Promise<Item[]> {
    const { cache, kind, guildId, create } = this.#options
    const entries = (await cache?.list(kind, guildId)) ?? []
    return entries.flatMap((data) => create(data) ?? [])
  }
}
