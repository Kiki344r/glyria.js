import type { DispatchData, DispatchName } from "../../events/dispatchTypes.js"
import type { CacheKind } from "../cache.js"
import type { CacheAccess } from "../cacheAccess.js"
import type { PreviousStates } from "./previousStates.js"

/** What is needed to update a cache, besides the event. */
export interface SyncContext {
  readonly cache: CacheAccess
  readonly shardId: number
  readonly shardCount: number
  /** ID of the bot. */
  readonly userId: string
  /** Whether the bot receives the changes of every member. */
  readonly followsMembers: boolean
  /** Whether someone listens to the event: the previous state is not read otherwise. */
  readonly wantsPrevious: boolean
}

/** How an event changes the cache. */
export interface CacheSync<Name extends DispatchName> {
  /** Kinds changed by the event. Nothing runs when the cache keeps none of them. */
  readonly kinds: readonly CacheKind[]
  /** Updates the cache, and returns the state before the event. */
  run(
    data: DispatchData[Name],
    context: SyncContext,
  ): Promise<Name extends keyof PreviousStates ? PreviousStates[Name] | undefined : void>
}

/** How several events change the cache. */
export type CacheSyncs<Name extends DispatchName> = { readonly [Key in Name]: CacheSync<Key> }
