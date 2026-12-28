/** Stores Discord objects. Implement it to plug in your own cache. */
export interface CacheAdapter {
  /** Maximum number of entries. No limit when omitted. */
  readonly limit?: number
  /**
   * Reads an entry.
   * @param key - Key of the entry
   */
  get(key: string): Promise<unknown>
  /**
   * Writes an entry.
   * @param key - Key of the entry
   * @param value - Value to store
   */
  set(key: string, value: unknown): Promise<void>
  /**
   * Removes an entry.
   * @returns Whether the entry existed
   */
  delete(key: string): Promise<boolean>
}

/** Options of {@link memoryCache}. */
export interface MemoryCacheOptions {
  /** Keep guilds. */
  guilds?: boolean
  /** Keep channels. */
  channels?: boolean
  /** Keep members, which uses the most memory. */
  members?: boolean
}

/**
 * Creates a cache that lives in the memory of the bot.
 * @param options - What to keep
 * @example
 * export default defineGlyriaConfig({
 *   cache: memoryCache({ guilds: true }),
 * })
 */
export declare function memoryCache(options?: MemoryCacheOptions): CacheAdapter
