import { setTimeout as wait } from "node:timers/promises"
import type { Cache, CacheEntries, CacheKind } from "@glyria/core"
import { copyThroughJson } from "../copy.js"

interface Entry {
  kind: CacheKind
  value: unknown
  guildId: string | undefined
}

/** Options of {@link SlowCache}. */
export interface SlowCacheOptions {
  /** Kinds to keep. Every kind when omitted. */
  kinds?: readonly CacheKind[]
}

/**
 * A cache that answers late and returns copies, like a cache in another process.
 * @example
 * const cache = new SlowCache(20)
 */
export class SlowCache implements Cache {
  /** Kinds given in the options. */
  readonly kinds?: readonly CacheKind[]
  readonly #entries = new Map<string, Entry>()

  /** @param delay - Milliseconds before each answer */
  constructor(
    readonly delay: number = 5,
    options: SlowCacheOptions = {},
  ) {
    if (options.kinds) this.kinds = options.kinds
  }

  async get<Kind extends CacheKind>(
    kind: Kind,
    id: string,
  ): Promise<CacheEntries[Kind] | undefined> {
    await wait(this.delay)
    return copyThroughJson(this.#entries.get(`${kind}:${id}`)?.value) as
      | CacheEntries[Kind]
      | undefined
  }

  async set<Kind extends CacheKind>(
    kind: Kind,
    id: string,
    value: CacheEntries[Kind],
    guildId?: string,
  ): Promise<void> {
    const entry = { kind, value: copyThroughJson(value), guildId }
    await wait(this.delay)
    this.#entries.set(`${kind}:${id}`, entry)
  }

  async delete(kind: CacheKind, id: string): Promise<void> {
    await wait(this.delay)
    this.#entries.delete(`${kind}:${id}`)
  }

  async list<Kind extends CacheKind>(kind: Kind, guildId?: string): Promise<CacheEntries[Kind][]> {
    await wait(this.delay)
    return [...this.#entries.values()]
      .filter((entry) => entry.kind === kind)
      .filter((entry) => guildId === undefined || entry.guildId === guildId)
      .map((entry) => copyThroughJson(entry.value) as CacheEntries[Kind])
  }

  async deleteGuild(guildId: string): Promise<void> {
    await wait(this.delay)
    this.#entries.delete(`guild:${guildId}`)
    for (const [key, entry] of this.#entries) {
      if (entry.guildId === guildId) this.#entries.delete(key)
    }
  }
}
