import type { Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { CacheView } from "./cacheView.js"

/**
 * Reads and changes one kind of Discord object. `cache` only reads the cache, and every `fetch`
 * method only calls Discord: neither falls back to the other.
 */
export abstract class Manager<Item> {
  readonly #client: GlyriaClient

  /** @param client - Client that sends the requests */
  constructor(client: GlyriaClient) {
    this.#client = client
  }

  /** Client that sends the requests. */
  get client(): GlyriaClient {
    return this.#client
  }

  /** Objects already in the cache. */
  abstract get cache(): CacheView<Item>

  /**
   * Asks Discord for an object, and never reads the cache.
   * @param id - ID of the object
   * @throws {@link RestError} with status `404` when it does not exist
   */
  abstract fetch(id: Snowflake): Promise<Item>
}
