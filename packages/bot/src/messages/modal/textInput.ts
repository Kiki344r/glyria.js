import type { APITextInputComponent } from "discord-api-types/v10"
import { ComponentType, TextInputStyle } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCustomId, checkMaxLength, checkRange, fail, named } from "../shared/checks.js"
import type { ModalFieldBuilder } from "./modalField.js"

/** Options of {@link textInput}. */
export interface TextInputOptions<Id extends string = string, Required extends boolean = boolean> {
  /** 1 to 100 characters, unique in the modal. */
  customId: Id
  /** `"paragraph"` takes several lines. Defaults to `"short"`. */
  style?: "short" | "paragraph"
  /** From 0 to 4,000. */
  minLength?: number
  /** From 1 to 4,000. */
  maxLength?: number
  /** Defaults to `true`. */
  required?: Required
  /** Text already written, 4,000 characters at most. */
  value?: string
  /** Shown while empty, 100 characters at most. */
  placeholder?: string
}

/**
 * A field to write in, placed in a `label()` of a modal, which holds its title.
 * @example
 * import { label, textInput } from "@glyria/bot"
 *
 * const reason = label({ label: "Reason" }, textInput({ customId: "reason", style: "paragraph" }))
 */
export const textInput = <const Id extends string, const Required extends boolean = true>(
  options: TextInputOptions<Id, Required>,
): MessageBuilder<APITextInputComponent> &
  ModalFieldBuilder<{
    readonly [Name in Id]: Required extends true ? "textInput" : "textInput?"
  }> =>
  builder(() => {
    const element = named("Text input", options.customId)
    checkCustomId(element, options.customId)
    checkRange(element, "minLength", options.minLength, 0, 4000)
    checkRange(element, "maxLength", options.maxLength, 1, 4000)
    if ((options.minLength ?? 0) > (options.maxLength ?? 4000)) {
      fail(element, "`minLength` is above `maxLength`. Lower it.")
    }
    checkMaxLength(element, "value", options.value, 4000)
    checkMaxLength(element, "placeholder", options.placeholder, 100)
    return compact<APITextInputComponent>({
      type: ComponentType.TextInput,
      custom_id: options.customId,
      style: options.style === "paragraph" ? TextInputStyle.Paragraph : TextInputStyle.Short,
      min_length: options.minLength,
      max_length: options.maxLength,
      required: options.required,
      value: options.value,
      placeholder: options.placeholder,
    })
  })
