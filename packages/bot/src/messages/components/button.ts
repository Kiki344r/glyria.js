import type { EmojiInput } from "@glyria/core"
import type { APIButtonComponent, APIButtonComponentWithCustomId } from "discord-api-types/v10"
import { ButtonStyle, ComponentType } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCustomId, checkMaxLength, checkText, fail, named } from "../shared/checks.js"
import { toComponentEmoji } from "../shared/emoji.js"

interface ButtonContent {
  /** Text of the button, 80 characters at most. A button needs a `label` or an `emoji`. */
  label?: string
  /** Such as `"🔥"` or `"<:party:123456789012345678>"`. */
  emoji?: EmojiInput
  /** Greys the button out. */
  disabled?: boolean
}

/** A button that sends an interaction to the bot. */
export interface ActionButtonOptions extends ButtonContent {
  /** Defaults to `"secondary"`. */
  style?: "primary" | "secondary" | "success" | "danger"
  /** Identifies the click, 1 to 100 characters, unique in the message. */
  customId: string
  url?: never
  skuId?: never
}

/** A button that opens a page. It sends no interaction. */
export interface LinkButtonOptions extends ButtonContent {
  style: "link"
  /** 512 characters at most. */
  url: string
  customId?: never
  skuId?: never
}

/** A button that sells a SKU of the application. Discord writes its text and its price. */
export interface PremiumButtonOptions {
  style: "premium"
  skuId: string
  disabled?: boolean
  customId?: never
  url?: never
  label?: never
  emoji?: never
}

/** Options of {@link button}. */
export type ButtonOptions = ActionButtonOptions | LinkButtonOptions | PremiumButtonOptions

const styles = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
} as const

const build = (options: ButtonOptions): APIButtonComponent => {
  const element = named("Button", options.customId ?? options.label ?? options.url)
  const type = ComponentType.Button
  if (options.style === "premium") {
    const extra = (["customId", "url", "label", "emoji"] as const).filter((key) => options[key])
    if (extra.length > 0) fail(element, `a premium button cannot have \`${extra.join("`, `")}\`.`)
    checkText(element, "skuId", options.skuId, 100)
    return compact({
      type,
      style: ButtonStyle.Premium,
      sku_id: options.skuId,
      disabled: options.disabled,
    })
  }
  if (!options.label && !options.emoji) fail(element, "it needs a `label` or an `emoji`.")
  checkMaxLength(element, "label", options.label, 80)
  const shared = {
    type,
    label: options.label,
    emoji: toComponentEmoji(options.emoji),
    disabled: options.disabled,
  } as const
  if (options.style === "link") {
    if (options.customId !== undefined) fail(element, "a link button cannot have a `customId`.")
    checkText(element, "url", options.url, 512)
    return compact({ ...shared, style: ButtonStyle.Link, url: options.url })
  }
  if (options.url !== undefined) fail(element, 'only a button of style "link" can have a `url`.')
  checkCustomId(element, options.customId)
  return compact<APIButtonComponentWithCustomId>({
    ...shared,
    style: styles[options.style ?? "secondary"],
    custom_id: options.customId,
  })
}

/**
 * A button, placed in an `actionRow()` or as the accessory of a `section()`.
 * @example
 * import { actionRow, button } from "@glyria/bot"
 *
 * const row = actionRow(
 *   button({ customId: "confirm", label: "Confirm", style: "success" }),
 *   button({ style: "link", url: "https://js.glyria.app", label: "Docs" }),
 * )
 */
export const button = (options: ButtonOptions): MessageBuilder<APIButtonComponent> =>
  builder(() => build(options))
