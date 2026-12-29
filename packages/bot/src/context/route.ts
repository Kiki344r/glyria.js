import type { GlyriaClient, InteractionKey } from "@glyria/core"
import type { Guards } from "./guards/guards.js"
import type { AutocompleteHandler } from "./autocompleteContext.js"
import type { ReplyContext } from "./replyContext.js"
import type { Theme } from "./theme.js"

/** What the bot gives to every handler. */
export interface Services {
  readonly client: GlyriaClient
  readonly theme: Theme
}

/** What an interaction contains, as far as a route reads it. Can be kept in the store. */
export interface InteractionInput {
  readonly guild_id?: string | undefined
  readonly data: unknown
}

/** Called with a context whose exact type was checked where the handler was defined. */
export type RouteHandler = (context: never) => unknown

/** A set of restrictions, and what it applies to. */
export interface GuardScope {
  /** Identifies the cooldowns, such as `/ban`. */
  readonly name: string
  readonly guards: Guards
}

/** Something that handles interactions: a command, a subcommand or a component. */
export interface Route {
  /** Unique, and readable in errors, such as `/role add` or `button ticket/:id/close`. */
  readonly name: string
  /** From the widest to the most precise. */
  readonly scopes: readonly GuardScope[]
  /** Reads what the user gave, such as `{ options }`. */
  read(client: GlyriaClient, interaction: InteractionInput): object
  /** Creates the context of {@link Route.execute}. */
  createContext(init: ContextInit, input: never): ReplyContext
  readonly execute: RouteHandler
  /** Called when the user accepts `ctx.confirm()`. */
  readonly onConfirm: RouteHandler | undefined
  /** By name of option. */
  readonly autocomplete?: ReadonlyMap<string, AutocompleteHandler>
}

/** What a context is made from. */
export interface ContextInit extends Services {
  readonly interaction: InteractionKey
  readonly shardId: number
  readonly route: Route
}
