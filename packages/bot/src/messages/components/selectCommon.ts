import { checkCustomId, checkMaxLength, checkValueRange } from "../shared/checks.js"

/** Options of every select menu. */
export interface SelectOptions<Id extends string = string> {
  /** Identifies the choice, 1 to 100 characters, unique in the message or modal. */
  customId: Id
  /** Shown while nothing is selected, 150 characters at most. */
  placeholder?: string
  /** Fewest choices, from 0 to 25. Defaults to 1. */
  minValues?: number
  /** Most choices, from 1 to 25. Defaults to 1. */
  maxValues?: number
  /** Modals only: whether an answer is needed. Defaults to `true`. */
  required?: boolean
  /** Messages only: greys the menu out. */
  disabled?: boolean
}

/** Checks what every select menu has, and converts it. */
export const toSelectData = (element: string, options: SelectOptions) => {
  checkCustomId(element, options.customId)
  checkMaxLength(element, "placeholder", options.placeholder, 150)
  checkValueRange(element, options, 1, 25)
  return {
    custom_id: options.customId,
    placeholder: options.placeholder,
    min_values: options.minValues,
    max_values: options.maxValues,
    required: options.required,
    disabled: options.disabled,
  }
}
