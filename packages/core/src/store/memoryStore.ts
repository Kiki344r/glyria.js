import { ExpiringMap } from "./expiringMap.js"
import { LocalStore } from "./localStore.js"

/**
 * Keeps the state of the bot in memory. Everything is lost when the bot stops: use
 * {@link FileStore} to keep it.
 * @example
 * const store = new MemoryStore()
 * const allowed = await store.setIfAbsent(`cooldown:${userId}`, true, { ttl: 5_000 })
 */
export class MemoryStore extends LocalStore {
  protected readonly values: ExpiringMap = new ExpiringMap()

  protected save(): void {
    // Nothing to keep besides the values in memory.
  }
}
