import type { Cache, CacheEntries, CacheKind } from "./cache.js"

/** Waits for every write before failing, so that none is still running when the next event comes. */
export const settle = async (writes: readonly Promise<unknown>[]): Promise<void> => {
  for (const result of await Promise.allSettled(writes)) {
    if (result.status === "rejected") throw result.reason
  }
}

/** Reads and writes only the kinds a cache keeps. */
export class CacheAccess {
  readonly #cache: Cache

  constructor(cache: Cache) {
    this.#cache = cache
  }

  keeps(kind: CacheKind): boolean {
    return this.#cache.kinds?.includes(kind) ?? true
  }

  async get<Kind extends CacheKind>(
    kind: Kind,
    id: string,
  ): Promise<CacheEntries[Kind] | undefined> {
    return this.keeps(kind) ? this.#cache.get(kind, id) : undefined
  }

  async list<Kind extends CacheKind>(kind: Kind, guildId?: string): Promise<CacheEntries[Kind][]> {
    return this.keeps(kind) ? this.#cache.list(kind, guildId) : []
  }

  async set<Kind extends CacheKind>(
    kind: Kind,
    id: string,
    value: CacheEntries[Kind],
    guildId?: string,
  ): Promise<void> {
    if (this.keeps(kind)) await this.#cache.set(kind, id, value, guildId)
  }

  async delete(kind: CacheKind, id: string): Promise<void> {
    if (this.keeps(kind)) await this.#cache.delete(kind, id)
  }

  deleteGuild(guildId: string): Promise<void> {
    return this.#cache.deleteGuild(guildId)
  }

  /** Changes a cached object. Does nothing when it is not cached. */
  async update<Kind extends CacheKind>(
    kind: Kind,
    id: string,
    change: (value: CacheEntries[Kind]) => CacheEntries[Kind],
    guildId?: string,
  ): Promise<void> {
    const value = await this.get(kind, id)
    if (value) await this.set(kind, id, change(value), guildId)
  }
}
