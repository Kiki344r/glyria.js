import type { ExpiringMap, StoredValue } from "./expiringMap.js"
import type { Store, StoreSetOptions } from "./store.js"

const toStoredValue = (key: string, value: unknown, { ttl }: StoreSetOptions): StoredValue => {
  if (ttl !== undefined && !(ttl > 0)) {
    throw new RangeError(`The \`ttl\` of "${key}" must be a number of milliseconds above 0.`)
  }
  const json = JSON.stringify(value) as string | undefined
  if (json === undefined) {
    throw new TypeError(
      `The value of "${key}" cannot be written as JSON. Use delete() to remove a value.`,
    )
  }
  return { json, expiresAt: ttl === undefined ? undefined : Date.now() + ttl }
}

const parse = <Value>(stored: StoredValue | undefined): Value | undefined =>
  stored && (JSON.parse(stored.json) as Value)

/**
 * A store used by one process. Each operation runs in one go, without waiting for anything, which
 * makes all of them atomic.
 */
export abstract class LocalStore implements Store {
  /** Values of the store. */
  protected abstract get values(): ExpiringMap

  /** Called before a value changes in memory. `undefined` when it is removed. */
  protected abstract save(key: string, value: StoredValue | undefined): void

  async get<Value = unknown>(key: string): Promise<Value | undefined> {
    return parse<Value>(this.values.get(key))
  }

  async set(key: string, value: unknown, options: StoreSetOptions = {}): Promise<void> {
    this.#write(key, toStoredValue(key, value, options))
  }

  async setIfAbsent(key: string, value: unknown, options: StoreSetOptions = {}): Promise<boolean> {
    const stored = toStoredValue(key, value, options)
    if (this.values.get(key)) return false
    this.#write(key, stored)
    return true
  }

  async take<Value = unknown>(key: string): Promise<Value | undefined> {
    const stored = this.values.get(key)
    if (stored) this.#remove(key)
    return parse<Value>(stored)
  }

  async delete(key: string): Promise<boolean> {
    const exists = this.values.get(key) !== undefined
    if (exists) this.#remove(key)
    return exists
  }

  async keys(prefix: string): Promise<string[]> {
    return this.values.entries().flatMap(([key]) => (key.startsWith(prefix) ? key : []))
  }

  #write(key: string, value: StoredValue): void {
    this.save(key, value)
    this.values.set(key, value)
  }

  #remove(key: string): void {
    this.save(key, undefined)
    this.values.delete(key)
  }
}
