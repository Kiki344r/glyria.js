import type { Encodable } from "@glyria/core"
import type {
  APICollapsibleComponent,
  APICollapsibleItem,
  APIComponentInCollapsibleItem,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, compact, encodeAll } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCount, checkText, named } from "../shared/checks.js"

/** A part of a collapsible that a user opens and closes. */
export interface CollapsibleSection {
  /** Plain text, 100 characters at most. */
  label: string
  /** Plain text below the label, 100 characters at most. */
  description?: string
  /** Open when the message appears. Defaults to `false`. */
  expanded?: boolean
  /** Shown when open, at least one. */
  components: readonly Encodable<APIComponentInCollapsibleItem>[]
}

const toItem = (item: CollapsibleSection): APICollapsibleItem => {
  const element = named("Collapsible item", item.label)
  checkText(element, "label", item.label, 100)
  if (item.description !== undefined) checkText(element, "description", item.description, 100)
  checkCount(element, "components", item.components.length, 1, 40)
  return compact<APICollapsibleItem>({
    label: item.label,
    description: item.description,
    expanded: item.expanded,
    components: encodeAll(item.components),
  })
}

/**
 * Items that open and close on the screen of each user, without sending an interaction. It cannot
 * hold another collapsible.
 * @param items - From 1 to 10 items
 * @example
 * import { collapsible, textDisplay } from "@glyria/bot"
 *
 * const changelog = collapsible(
 *   { label: "New content", expanded: true, components: [textDisplay("A new map")] },
 *   { label: "Fixes", components: [textDisplay("Cows no longer stack")] },
 * )
 */
export const collapsible = (
  ...items: readonly CollapsibleSection[]
): MessageBuilder<APICollapsibleComponent> =>
  builder(() => {
    checkCount("Collapsible", "items", items.length, 1, 10)
    return {
      type: ComponentType.Collapsible,
      items: items.map(toItem),
    }
  })
