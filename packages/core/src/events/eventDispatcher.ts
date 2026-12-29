import type { Cache } from "../cache/cache.js"
import { CacheAccess } from "../cache/cacheAccess.js"
import type { CacheSync, SyncContext } from "../cache/sync/cacheSync.js"
import { channelSyncs } from "../cache/sync/channelSync.js"
import { guildSyncs } from "../cache/sync/guildSync.js"
import { memberSyncs } from "../cache/sync/memberSync.js"
import { messageSyncs } from "../cache/sync/messageSync.js"
import type { EventEmitter } from "../client/eventEmitter.js"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { GatewayEvent } from "../gateway/gateway.js"
import type { ClientEvents, ErrorPayload } from "./clientEvents.js"
import type { DispatchData, DispatchName } from "./dispatchTypes.js"
import type { KnownEvent } from "./eventDefinitions.js"
import { eventsByDispatch } from "./eventDefinitions.js"
import { GuildAvailability } from "./guildAvailability.js"

const syncs: { readonly [Name in DispatchName]?: CacheSync<Name> } = {
  ...guildSyncs,
  ...channelSyncs,
  ...memberSyncs,
  ...messageSyncs,
}

/** Options of {@link EventDispatcher}. */
export interface EventDispatcherOptions {
  client: GlyriaClient
  emitter: EventEmitter<ClientEvents>
  cache: Cache | undefined
  /** Whether the bot receives the changes of every member. */
  followsMembers: boolean
  onError(payload: ErrorPayload): void
}

/**
 * Turns events of Discord into events of the client.
 *
 * Without a cache, listeners are called at once. With a cache, the events of a shard wait for each
 * other: a listener always finds the cache in the state its event describes. Listeners are never
 * waited for. Interactions do not wait for the cache, because they expire after 3 seconds.
 */
export class EventDispatcher {
  readonly #options: EventDispatcherOptions
  readonly #cache: CacheAccess | undefined
  readonly #availability = new GuildAvailability()
  /** Last pending event of each shard. A shard without pending event is missing. */
  readonly #pending = new Map<number, Promise<void>>()

  constructor(options: EventDispatcherOptions) {
    this.#options = options
    this.#cache = options.cache && new CacheAccess(options.cache)
  }

  /** Handles an event. Events of a shard must be given in their order. */
  handle(event: GatewayEvent): void {
    const { emitter } = this.#options
    if (emitter.has("raw")) emitter.emit("raw", event)
    const known = eventsByDispatch.get(event.name)
    if (!known) return
    const joined = this.#trackGuild(event)
    // A guild sent while it is down has no data: Discord sends it again later.
    if (joined === undefined) return

    const sync = this.#findSync(known.dispatch)
    const listened = emitter.has(known.name)
    if (!sync && !listened) return
    const { shardId } = event
    const pending = this.#pending.get(shardId)
    if (!sync && (!pending || known.dispatch === "INTERACTION_CREATE")) {
      this.#emit(known, event, joined, undefined)
      return
    }
    const next = (pending ?? Promise.resolve()).then(async () => {
      const previous = sync && (await this.#updateCache(sync, known, event, listened))
      if (listened) this.#emit(known, event, joined, previous)
      if (this.#pending.get(shardId) === next) this.#pending.delete(shardId)
    })
    this.#pending.set(shardId, next)
  }

  /** Waits until every event already received is in the cache and sent to the listeners. */
  async drain(): Promise<void> {
    await Promise.all(this.#pending.values())
  }

  /** @returns Whether the bot joined a guild, or `undefined` when the event must be ignored */
  #trackGuild({ shardId, name, data }: GatewayEvent): boolean | undefined {
    if (name === "GUILD_CREATE") {
      return this.#availability.created(shardId, data as DispatchData["GUILD_CREATE"])
    }
    if (name === "GUILD_DELETE") {
      this.#availability.deleted(shardId, data as DispatchData["GUILD_DELETE"])
    } else if (name === "READY") {
      this.#availability.ready(shardId, data as DispatchData["READY"])
    }
    return false
  }

  #findSync(name: DispatchName): CacheSync<DispatchName> | undefined {
    const cache = this.#cache
    const sync = cache && (syncs[name] as CacheSync<DispatchName> | undefined)
    return sync?.kinds.some((kind) => cache?.keeps(kind)) ? sync : undefined
  }

  async #updateCache(
    sync: CacheSync<DispatchName>,
    known: KnownEvent,
    { shardId, data }: GatewayEvent,
    wantsPrevious: boolean,
  ): Promise<unknown> {
    const { client, followsMembers, onError } = this.#options
    const context: SyncContext = {
      cache: this.#cache as CacheAccess,
      shardId,
      shardCount: client.shardCount,
      userId: client.user.id,
      followsMembers,
      wantsPrevious,
    }
    try {
      return await sync.run(data as never, context)
    } catch (error) {
      onError({ error, source: "cache", event: known.name, shardId })
      return undefined
    }
  }

  #emit(known: KnownEvent, event: GatewayEvent, joined: boolean, previous: unknown): void {
    const { client, emitter, onError } = this.#options
    const { shardId, data } = event
    let payload: object
    try {
      payload = { shardId, ...known.build(data as never, { client, joined, previous } as never) }
    } catch (error) {
      // Data Glyria did not expect must not stop the events that follow.
      onError({ error, source: "event", event: known.name, shardId })
      return
    }
    emitter.emit(known.name, payload as never)
  }
}
