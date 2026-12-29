import { checkComponents } from "@glyria/core"
import type { Encodable } from "@glyria/core"
import type {
  APIComponentInLabel,
  APILabelComponent,
  APIModalInteractionResponseCallbackData,
  APITextDisplayComponent,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, compact, encode, encodeAll } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import {
  checkCount,
  checkCustomId,
  checkOptionalMinimum,
  checkText,
  fail,
  named,
} from "../shared/checks.js"
import type { FieldsOf, ModalFieldBuilder } from "./modalField.js"

/** Options of {@link label}. */
export interface LabelOptions {
  /** Title of the field, 45 characters at most. */
  label: string
  /** Help text, 100 characters at most. Shown above or below the field. */
  description?: string
}

/** Options of {@link modal}. */
export interface ModalOptions {
  /** Identifies the submission, 1 to 100 characters. */
  customId: string
  /** 45 characters at most. */
  title: string
}

/** Select menus follow other rules in a modal than in a message. */
const checkInModal = (component: APIComponentInLabel): void => {
  const element = named("Modal field", component.custom_id)
  if ("disabled" in component && component.disabled !== undefined) {
    fail(element, "a modal cannot have a disabled component. Remove `disabled`.")
  }
  if ("min_values" in component) {
    const required = "required" in component ? component.required : undefined
    checkOptionalMinimum(element, component.min_values, required)
  }
}

/**
 * The title of a field of a modal, around a text input, a select menu, a file upload, a radio
 * group, a checkbox, a checkbox group or a color picker.
 */
export const label = <const Field extends Encodable<APIComponentInLabel>>(
  options: LabelOptions,
  component: Field,
): MessageBuilder<APILabelComponent> & ModalFieldBuilder<FieldsOf<Field>> =>
  builder(() => {
    const element = named("Label", options.label)
    checkText(element, "label", options.label, 45)
    if (options.description !== undefined) {
      checkText(element, "description", options.description, 100)
    }
    const data = encode<APIComponentInLabel>(component)
    checkInModal(data)
    return compact<APILabelComponent>({
      type: ComponentType.Label,
      label: options.label,
      description: options.description,
      component: data,
    })
  })

/**
 * A form shown in answer to an interaction.
 * @param components - From 1 to 5 labels and text displays
 * @example
 * import { label, modal, textDisplay, textInput } from "@glyria/bot"
 *
 * await ctx.showModal(
 *   modal(
 *     { customId: "report", title: "Report a bug" },
 *     textDisplay("Thank you for helping."),
 *     label({ label: "What happened?" }, textInput({ customId: "what", style: "paragraph" })),
 *   ),
 * )
 */
export const modal = (
  options: ModalOptions,
  ...components: readonly Encodable<APILabelComponent | APITextDisplayComponent>[]
): MessageBuilder<APIModalInteractionResponseCallbackData> =>
  builder(() => {
    const element = named("Modal", options.customId)
    checkCustomId(element, options.customId)
    checkText(element, "title", options.title, 45)
    checkCount(element, "components", components.length, 1, 5)
    const data = encodeAll<APILabelComponent | APITextDisplayComponent>(components)
    checkComponents(element, data)
    return { custom_id: options.customId, title: options.title, components: data }
  })
