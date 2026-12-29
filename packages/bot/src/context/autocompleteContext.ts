import type { AutocompleteChoice } from "@glyria/core"
import { InteractionContext } from "./interactionContext.js"
import type { ContextInit } from "./route.js"

/** A choice to suggest: a value shown as is, or a value with the name to show. */
export type SuggestedChoice<Value extends string | number = string | number> =
  | Value
  | (AutocompleteChoice & { value: Value })

/**
 * Suggests choices while the user types. Discord shows the first 25.
 * @returns Values, or names with their values. An empty list shows that nothing matches
 */
export type AutocompleteHandler<Value extends string | number = string | number> = (
  ctx: AutocompleteContext,
) => readonly SuggestedChoice<Value>[] | Promise<readonly SuggestedChoice<Value>[]>

/** Context of `setAutocomplete()`. */
export class AutocompleteContext extends InteractionContext {
  /** What the user typed so far. Empty at first, and always a text, even for a number option. */
  readonly value: string
  /** The other options already filled in, as sent by Discord: an ID for a user, for example. */
  readonly options: Readonly<Record<string, string | number | boolean | undefined>>

  /** @internal */
  constructor(
    init: ContextInit,
    value: string,
    options: Readonly<Record<string, string | number | boolean | undefined>>,
  ) {
    super(init)
    this.value = value
    this.options = options
  }
}
