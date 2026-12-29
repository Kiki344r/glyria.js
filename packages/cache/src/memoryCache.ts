import type { Cache, CacheEntries, CacheKind } from "@glyria/core"
import { KindStore } from "./kindStore.js"

/** Options of a {@link MemoryCache}. */
export interface MemoryCacheOptions {
  /**
   * Maximum number of objects of each kind, all guilds together. When a kind is full, the object
   * added first is removed. `0` keeps none of a kind, `Infinity` removes the limit.
   *
   * By default, 1,000 messages, 10,000 users and 10,000 members are kept, because they never stop
   * coming. Guilds, channels and roles have no limit.
   */
  limits?: Partial<Record<CacheKind, number>>
}

const DEFAULT_LIMITS: Readonly<Record<CacheKind, number>> = {
  guild: Infinity,
  channel: Infinity,
  role: Infinity,
  member: 10_000,
  user: 10_000,
  message: 1000,
}

/**
 * Keeps Discord objects in the memory of the bot. It starts empty again when the bot restarts.
 *
 * Objects are not copied: `get` and `list` return the ones given to `set`, so do not modify them.
 * To change an object, `set` a new one.
 * @example
 * // glyria.config.ts
 * import { defineGlyriaConfig } from "@glyria/bot"
 * import { MemoryCache } from "@glyria/cache"
 *
 * export default defineGlyriaConfig({
 *   intents: ["Guilds", "GuildMessages"],
 *   cache: new MemoryCache({ limits: { message: 5000, user: 0 } }),
 * })
 */
export class MemoryCache implements Cache {
  /** Kinds with a limit above `0`. */
  readonly kinds: readonly CacheKind[]
  readonly #stores = new Map<CacheKind, KindStore<CacheEntries[CacheKind]>>()

  /** @throws RangeError when a limit is not a positive integer, `0` or `Infinity` */
  constructor({ limits }: MemoryCacheOptions = {}) {
    for (const [kind, limit] of Object.entries({ ...DEFAULT_LIMITS, ...limits })) {
      if (limit !== Infinity && !(Number.isInteger(limit) && limit >= 0)) {
        throw new RangeError(
          `limits.${kind} is ${limit}: use a positive integer, 0 to disable or Infinity`,
        )
      }
      if (limit > 0) this.#stores.set(kind as CacheKind, new KindStore(limit))
    }
    this.kinds = [...this.#stores.keys()]
  }

  async get<Kind extends CacheKind>(
    kind: Kind,
    id: string,
  ): Promise<CacheEntries[Kind] | undefined> {
    return this.#store(kind)?.get(id)
  }

  /** Does nothing when the kind is disabled. */
  async set<Kind extends CacheKind>(
    kind: Kind,
    id: string,
    value: CacheEntries[Kind],
    guildId?: string,
  ): Promise<void> {
    this.#store(kind)?.set(id, value, guildId)
  }

  async delete(kind: CacheKind, id: string): Promise<void> {
    this.#store(kind)?.delete(id)
  }

  async list<Kind extends CacheKind>(kind: Kind, guildId?: string): Promise<CacheEntries[Kind][]> {
    return this.#store(kind)?.list(guildId) ?? []
  }

  async deleteGuild(guildId: string): Promise<void> {
    this.#store("guild")?.delete(guildId)
    for (const store of this.#stores.values()) store.deleteGuild(guildId)
  }

  /** A store only receives the values of its kind. */
  #store<Kind extends CacheKind>(kind: Kind): KindStore<CacheEntries[Kind]> | undefined {
    return this.#stores.get(kind) as KindStore<CacheEntries[Kind]> | undefined
  }
}
