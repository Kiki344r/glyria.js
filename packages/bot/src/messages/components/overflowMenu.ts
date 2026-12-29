import type { EmojiInput, Encodable } from "@glyria/core"
import type { APIMenuActionItemComponent, APIOverflowMenuComponent } from "discord-api-types/v10"
import { ComponentType, MenuActionItemStyle } from "discord-api-types/v10"
import { builder, compact, encodeAll } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import {
  checkCount,
  checkCustomId,
  checkMaxLength,
  checkText,
  fail,
  named,
} from "../shared/checks.js"
import { toComponentEmoji } from "../shared/emoji.js"

interface MenuItemContent {
  /** 80 characters at most. */
  label: string
  /** Shown below the label, 100 characters at most. */
  description?: string
  emoji?: EmojiInput
  disabled?: boolean
}

/** An item that sends an interaction to the bot. */
export interface ActionMenuItemOptions extends MenuItemContent {
  /** Defaults to `"default"`. */
  style?: "default" | "danger"
  /** 1 to 100 characters, unique in the message. */
  customId: string
  url?: never
}

/** An item that opens a page. */
export interface LinkMenuItemOptions extends MenuItemContent {
  style: "link"
  /** 512 characters at most. */
  url: string
  customId?: never
}

/** Options of {@link menuItem}. */
export type MenuItemOptions = ActionMenuItemOptions | LinkMenuItemOptions

/** Items of a menu shown together. */
export interface MenuGroup {
  /** Title of the group, 80 characters at most. */
  label?: string
  /** From 1 to 8 items. */
  components: readonly Encodable<APIMenuActionItemComponent>[]
}

const toItem = (options: MenuItemOptions): APIMenuActionItemComponent => {
  const element = named("Menu item", options.customId ?? options.label)
  checkText(element, "label", options.label, 80)
  checkMaxLength(element, "description", options.description, 100)
  const shared = {
    type: ComponentType.MenuActionItem,
    label: options.label,
    description: options.description,
    emoji: toComponentEmoji(options.emoji),
    disabled: options.disabled,
  } as const
  if (options.style === "link") {
    if (options.customId !== undefined) fail(element, "a link item cannot have a `customId`.")
    checkText(element, "url", options.url, 512)
    return compact({ ...shared, style: MenuActionItemStyle.Link, url: options.url })
  }
  if (options.url !== undefined) fail(element, 'only an item of style "link" can have a `url`.')
  checkCustomId(element, options.customId)
  const style =
    options.style === "danger" ? MenuActionItemStyle.Danger : MenuActionItemStyle.Default
  return compact({ ...shared, style, custom_id: options.customId })
}

/** An item of an `overflowMenu()`. */
export const menuItem = (options: MenuItemOptions): MessageBuilder<APIMenuActionItemComponent> =>
  builder(() => toItem(options))

/**
 * A button that opens a menu of actions, placed in an `actionRow()` or as the accessory of a
 * `section()`. It only works in a message made of components.
 * @param groups - From 1 to 8 groups, with 8 items at most altogether
 * @example
 * import { actionRow, menuItem, overflowMenu } from "@glyria/bot"
 *
 * const row = actionRow(
 *   overflowMenu({
 *     label: "Moderation",
 *     components: [
 *       menuItem({ customId: "kick", label: "Kick" }),
 *       menuItem({ customId: "ban", label: "Ban", style: "danger" }),
 *     ],
 *   }),
 * )
 */
export const overflowMenu = (
  ...groups: readonly MenuGroup[]
): MessageBuilder<APIOverflowMenuComponent> =>
  builder(() => {
    const element = "Overflow menu"
    checkCount(element, "groups", groups.length, 1, 8)
    const encoded = groups.map((group) => {
      const name = named(`${element}, group`, group.label)
      if (group.label !== undefined) checkText(name, "label", group.label, 80)
      checkCount(name, "items", group.components.length, 1, 8)
      return compact<APIOverflowMenuComponent["groups"][number]>({
        label: group.label,
        components: encodeAll(group.components),
      })
    })
    const items = encoded.flatMap((group) => group.components)
    checkCount(element, "items", items.length, 1, 8)
    return { type: ComponentType.OverflowMenu, groups: encoded }
  })
