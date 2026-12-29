import type { Encodable } from "@glyria/core"
import type {
  APIActionRowComponent,
  APIButtonComponent,
  APIComponentInMessageActionRow,
  APIOverflowMenuComponent,
  APISelectMenuComponent,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, encodeAll } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCount, fail } from "../shared/checks.js"

/**
 * A line of interactive components: up to 5 buttons and overflow menus, or a single select menu.
 * @example
 * import { actionRow, button } from "@glyria/bot"
 *
 * await ctx.reply({
 *   content: "Ready?",
 *   components: [actionRow(button({ customId: "go", label: "Go", style: "primary" }))],
 * })
 */
export const actionRow = (
  ...components:
    | readonly Encodable<APIButtonComponent | APIOverflowMenuComponent>[]
    | readonly [Encodable<APISelectMenuComponent>]
): MessageBuilder<APIActionRowComponent<APIComponentInMessageActionRow>> =>
  builder(() => {
    const element = "Action row"
    const encoded = encodeAll<APIComponentInMessageActionRow>(components)
    checkCount(element, "components", encoded.length, 1, 5)
    const isSelect = ({ type }: APIComponentInMessageActionRow): boolean =>
      type !== ComponentType.Button && type !== ComponentType.OverflowMenu
    if (encoded.length > 1 && encoded.some(isSelect)) {
      fail(element, "a select menu takes a whole row. Put it in an action row of its own.")
    }
    return { type: ComponentType.ActionRow, components: encoded }
  })
