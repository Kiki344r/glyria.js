import type {
  APICheckboxComponent,
  APICheckboxGroupComponent,
  APIColorPickerComponent,
  APIRadioGroupComponent,
  APIRadioGroupOption,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import {
  checkCount,
  checkCustomId,
  checkMaxLength,
  checkOptionalMinimum,
  checkText,
  checkUnique,
  checkValueRange,
  fail,
  named,
} from "../shared/checks.js"
import { toColor } from "../shared/color.js"
import type { ColorInput } from "../shared/color.js"
import type { ModalFieldBuilder } from "./modalField.js"

/** A choice of a `radioGroup()` or a `checkboxGroup()`. */
export interface GroupChoice {
  /** Received by the bot, 100 characters at most, unique in the group. */
  value: string
  /** 100 characters at most. */
  label: string
  /** 100 characters at most. */
  description?: string
  /** Checked when the modal opens. */
  default?: boolean
}

/** Options of {@link radioGroup}. */
export interface RadioGroupOptions<Id extends string = string, Required extends boolean = boolean> {
  /** 1 to 100 characters, unique in the modal. */
  customId: Id
  /** From 2 to 10 choices. */
  options: readonly GroupChoice[]
  /** Defaults to `true`. */
  required?: Required
}

/** Options of {@link checkboxGroup}. */
export interface CheckboxGroupOptions<Id extends string = string> {
  /** 1 to 100 characters, unique in the modal. */
  customId: Id
  /** From 1 to 10 choices. */
  options: readonly GroupChoice[]
  /** Fewest choices, from 0 to 10. Defaults to 1. */
  minValues?: number
  /** Most choices, from 1 to 10. Defaults to the number of options. */
  maxValues?: number
  /** Defaults to `true`. */
  required?: boolean
}

/** Options of {@link checkbox}. */
export interface CheckboxOptions<Id extends string = string> {
  /** 1 to 100 characters, unique in the modal. */
  customId: Id
  /** Checked when the modal opens. */
  default?: boolean
}

/** Options of {@link colorPicker}. */
export interface ColorPickerOptions<
  Id extends string = string,
  Required extends boolean = boolean,
> {
  /** 1 to 100 characters, unique in the modal. */
  customId: Id
  /** Defaults to `true`. */
  required?: Required
  /** Color selected when the modal opens. */
  default?: ColorInput
}

const toChoices = (element: string, choices: readonly GroupChoice[]): APIRadioGroupOption[] => {
  checkUnique(
    element,
    "value",
    choices.map(({ value }) => value),
  )
  return choices.map((choice) => {
    const option = named(`${element}, option`, choice.value)
    checkText(option, "value", choice.value, 100)
    checkText(option, "label", choice.label, 100)
    checkMaxLength(option, "description", choice.description, 100)
    return compact<APIRadioGroupOption>({
      value: choice.value,
      label: choice.label,
      description: choice.description,
      default: choice.default,
    })
  })
}

/**
 * One choice among 2 to 10, placed in a `label()`.
 * @example
 * import { label, radioGroup } from "@glyria/bot"
 *
 * const role = label(
 *   { label: "Class" },
 *   radioGroup({
 *     customId: "class",
 *     options: [
 *       { value: "warrior", label: "Warrior" },
 *       { value: "wizard", label: "Wizard" },
 *     ],
 *   }),
 * )
 */
export const radioGroup = <const Id extends string, const Required extends boolean = true>(
  options: RadioGroupOptions<Id, Required>,
): MessageBuilder<APIRadioGroupComponent> &
  ModalFieldBuilder<{
    readonly [Name in Id]: Required extends true ? "radioGroup" : "radioGroup?"
  }> =>
  builder(() => {
    const element = named("Radio group", options.customId)
    checkCustomId(element, options.customId)
    checkCount(element, "options", options.options.length, 2, 10)
    if (options.options.filter((choice) => choice.default).length > 1) {
      fail(element, "only one option can be `default`.")
    }
    return compact<APIRadioGroupComponent>({
      type: ComponentType.RadioGroup,
      custom_id: options.customId,
      options: toChoices(element, options.options),
      required: options.required,
    })
  })

/** Several choices among 1 to 10, placed in a `label()`. */
export const checkboxGroup = <const Id extends string>(
  options: CheckboxGroupOptions<Id>,
): MessageBuilder<APICheckboxGroupComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "checkboxGroup" }> =>
  builder(() => {
    const element = named("Checkbox group", options.customId)
    const { length } = options.options
    checkCustomId(element, options.customId)
    checkCount(element, "options", length, 1, 10)
    checkValueRange(element, options, length, 10)
    checkOptionalMinimum(element, options.minValues, options.required)
    if ((options.minValues ?? 1) > length) {
      fail(element, `\`minValues\` is ${options.minValues} but there are only ${length} options.`)
    }
    const max = options.maxValues ?? length
    const checked = options.options.filter((choice) => choice.default).length
    if (checked > max)
      fail(element, `${checked} options are \`default\` but the maximum is ${max}.`)
    return compact<APICheckboxGroupComponent>({
      type: ComponentType.CheckboxGroup,
      custom_id: options.customId,
      options: toChoices(element, options.options),
      min_values: options.minValues,
      max_values: options.maxValues,
      required: options.required,
    })
  })

/** A yes or no question, placed in a `label()`. To require it, use a `checkboxGroup()`. */
export const checkbox = <const Id extends string>(
  options: CheckboxOptions<Id>,
): MessageBuilder<APICheckboxComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "checkbox" }> =>
  builder(() => {
    checkCustomId(named("Checkbox", options.customId), options.customId)
    return compact<APICheckboxComponent>({
      type: ComponentType.Checkbox,
      custom_id: options.customId,
      default: options.default,
    })
  })

/** Lets a user pick a color, received as a number. Placed in a `label()`. */
export const colorPicker = <const Id extends string, const Required extends boolean = true>(
  options: ColorPickerOptions<Id, Required>,
): MessageBuilder<APIColorPickerComponent> &
  ModalFieldBuilder<{
    readonly [Name in Id]: Required extends true ? "colorPicker" : "colorPicker?"
  }> =>
  builder(() => {
    const element = named("Color picker", options.customId)
    checkCustomId(element, options.customId)
    return compact<APIColorPickerComponent>({
      type: ComponentType.ColorPicker,
      custom_id: options.customId,
      required: options.required,
      default: toColor(element, options.default),
    })
  })
