/** A value written as JSON, as a store shared by several processes would keep it. */
export interface StoredValue {
  readonly json: string
  /** Timestamp after which the value no longer exists. */
  readonly expiresAt: number | undefined
}

/** Entries checked at each write. More than one, so that expired values cannot pile up. */
const sweepSize = 2

/**
 * A map whose values can expire. Expired values are removed a few at a time when others are
 * written: no timer keeps the process alive, and no write has to go through the whole map.
 */
export class ExpiringMap {
  readonly #values = new Map<string, StoredValue>()
  #sweep = this.#values.entries()

  /** Number of values in memory, expired ones included. */
  get size(): number {
    return this.#values.size
  }

  get(key: string): StoredValue | undefined {
    const value = this.#values.get(key)
    if (!value || !isExpired(value)) return value
    this.#values.delete(key)
    return undefined
  }

  set(key: string, value: StoredValue): void {
    this.#values.set(key, value)
    this.#removeSomeExpired()
  }

  delete(key: string): void {
    this.#values.delete(key)
  }

  /** Values that still exist. */
  entries(): [string, StoredValue][] {
    return [...this.#values].filter(([, value]) => !isExpired(value))
  }

  #removeSomeExpired(): void {
    for (let checked = 0; checked < sweepSize; checked++) {
      const { done, value: entry } = this.#sweep.next()
      if (done) {
        this.#sweep = this.#values.entries()
        return
      }
      const [key, value] = entry
      if (isExpired(value)) this.#values.delete(key)
    }
  }
}

const isExpired = ({ expiresAt }: StoredValue): boolean =>
  expiresAt !== undefined && expiresAt <= Date.now()
