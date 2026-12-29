import type { EmojiInput } from "@glyria/core"
import type { APISelectMenuOption, APIStringSelectComponent } from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import {
  checkCount,
  checkMaxLength,
  checkText,
  checkUnique,
  fail,
  named,
} from "../shared/checks.js"
import { toComponentEmoji } from "../shared/emoji.js"
import { toSelectData } from "./selectCommon.js"
import type { SelectOptions } from "./selectCommon.js"
import type { ModalFieldBuilder } from "../modal/modalField.js"

/** A choice of a `stringSelect()`. */
export interface SelectChoice {
  /** Shown to the user, 100 characters at most. */
  label: string
  /** Received by the bot, 100 characters at most, unique in the menu. */
  value: string
  /** 100 characters at most. */
  description?: string
  emoji?: EmojiInput
  /** Selected when the menu appears. */
  default?: boolean
}

/** Options of {@link stringSelect}. */
export interface StringSelectOptions<Id extends string = string> extends SelectOptions<Id> {
  /** From 1 to 25 choices. */
  options: readonly SelectChoice[]
}

const toChoice = (element: string, choice: SelectChoice): APISelectMenuOption => {
  const option = named(`${element}, option`, choice.value)
  checkText(option, "label", choice.label, 100)
  checkText(option, "value", choice.value, 100)
  checkMaxLength(option, "description", choice.description, 100)
  return compact<APISelectMenuOption>({
    label: choice.label,
    value: choice.value,
    description: choice.description,
    emoji: toComponentEmoji(choice.emoji),
    default: choice.default,
  })
}

/**
 * A menu of your own choices, placed in an `actionRow()` or, in a modal, in a `label()`.
 * @example
 * import { actionRow, stringSelect } from "@glyria/bot"
 *
 * const row = actionRow(
 *   stringSelect({
 *     customId: "bug",
 *     placeholder: "Favorite bug?",
 *     options: [
 *       { label: "Ant", value: "ant", emoji: "🐜" },
 *       { label: "Butterfly", value: "butterfly" },
 *     ],
 *   }),
 * )
 */
export const stringSelect = <const Id extends string>(
  options: StringSelectOptions<Id>,
): MessageBuilder<APIStringSelectComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "stringSelect" }> =>
  builder(() => {
    const element = named("String select", options.customId)
    const data = toSelectData(element, options)
    const choices = options.options
    checkCount(element, "options", choices.length, 1, 25)
    const values = choices.map(({ value }) => value)
    checkUnique(element, "value", values)
    const min = options.minValues ?? 1
    if (min > choices.length) {
      fail(element, `\`minValues\` is ${min} but there are only ${choices.length} options.`)
    }
    const max = options.maxValues ?? 1
    const selected = choices.filter((choice) => choice.default).length
    if (selected > max) {
      fail(element, `${selected} options are \`default\` but \`maxValues\` is ${max}.`)
    }
    return compact<APIStringSelectComponent>({
      type: ComponentType.StringSelect,
      ...data,
      options: choices.map((choice) => toChoice(element, choice)),
    })
  })
