/** Options to write in a {@link Store}. */
export interface StoreSetOptions {
  /** Milliseconds before the value disappears. Kept forever when omitted. */
  ttl?: number
}

/**
 * Keeps the state of the bot, such as cooldowns and sessions. It can be shared by several
 * processes, so values must be serializable to JSON.
 */
export interface Store {
  /** Reads a value. Resolves to `undefined` when it does not exist or has expired. */
  get<Value = unknown>(key: string): Promise<Value | undefined>
  /** Writes a value, and replaces its expiration. */
  set(key: string, value: unknown, options?: StoreSetOptions): Promise<void>
  /**
   * Writes a value only if the key is free. Must be atomic: when two processes start the same
   * cooldown, only one gets `true`.
   */
  setIfAbsent(key: string, value: unknown, options?: StoreSetOptions): Promise<boolean>
  /**
   * Reads and removes a value. Must be atomic: when a button is clicked twice, only one click
   * gets the session.
   */
  take<Value = unknown>(key: string): Promise<Value | undefined>
  /** Removes a value. Resolves to `false` when it did not exist. */
  delete(key: string): Promise<boolean>
  /** Lists the keys that start with a prefix. */
  keys(prefix: string): Promise<string[]>
}
