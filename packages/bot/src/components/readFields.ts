import type {
  APIModalInteractionResponseCallbackData,
  APIModalSubmission,
  ModalSubmitComponent,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import type { ResolvedObjects } from "../context/resolvedObjects.js"
import type { ModalFields, ModalFieldType, ModalFieldValues } from "./componentTypes.js"
import { fieldTypes } from "./componentTypes.js"

const typeNames = new Map(
  Object.entries(fieldTypes).map(([name, type]) => [type, name as keyof ModalFieldValues]),
)

/** Types that give no value when they are left empty. The others give a list. */
const canBeEmpty = new Set<string>(["textInput", "radioGroup", "colorPicker"])

/** Fields of a modal, by `customId`. */
export const definitionsOf = ({
  components,
}: APIModalInteractionResponseCallbackData): ModalFields => {
  const definitions: Record<string, ModalFieldType> = {}
  for (const component of components) {
    if (component.type !== ComponentType.Label) continue
    const field = component.component
    const type = typeNames.get(field.type)
    // A type that this version does not know is left out.
    if (!type) continue
    const optional = canBeEmpty.has(type) && "required" in field && field.required === false
    definitions[field.custom_id] = (optional ? `${type}?` : type) as ModalFieldType
  }
  return definitions
}

/** Fields of a submission, inside their labels. */
const listFields = (submission: APIModalSubmission): ModalSubmitComponent[] =>
  submission.components.flatMap((component) => {
    if (component.type === ComponentType.Label) return [component.component]
    return component.type === ComponentType.ActionRow ? component.components : []
  })

const toValue = (field: ModalSubmitComponent, resolved: ResolvedObjects): unknown => {
  switch (field.type) {
    case ComponentType.UserSelect:
      return field.values.map((id) => resolved.user(id))
    case ComponentType.RoleSelect:
      return field.values.map((id) => resolved.role(id))
    case ComponentType.MentionableSelect:
      return field.values.map((id) => resolved.mentionable(id))
    case ComponentType.ChannelSelect:
      return field.values.map((id) => resolved.channel(id))
    case ComponentType.FileUpload:
      return field.values.map((id) => resolved.attachment(id))
    case ComponentType.StringSelect:
    case ComponentType.CheckboxGroup:
      return field.values
    default:
      // An empty text or `null` when the user left it out.
      return field.value === "" ? undefined : (field.value ?? undefined)
  }
}

/**
 * Reads the fields of a submitted modal.
 * @param name - Component, for errors
 * @param definitions - Fields expected, from `setFields()`
 * @throws When the modal does not match its definition
 */
export const readFields = (
  name: string,
  submission: APIModalSubmission,
  definitions: ModalFields,
  resolved: ResolvedObjects,
): Record<string, unknown> => {
  const submitted = new Map(listFields(submission).map((field) => [field.custom_id, field]))
  return Object.fromEntries(
    Object.entries(definitions).map(([customId, definition]) => {
      const refuse = (problem: string): never => {
        throw new Error(
          `The ${name} that was submitted does not match its setFields(): the field "${customId}" ${problem}`,
        )
      }
      const field = submitted.get(customId)
      if (!field)
        return refuse(
          "is missing. Show the modal with modal() of the component, or give it the same fields.",
        )
      const type = definition.replace("?", "") as keyof ModalFieldValues
      if (field.type !== fieldTypes[type]) return refuse(`is not a ${type}.`)
      const value = toValue(field, resolved)
      if (value === undefined && !definition.endsWith("?")) {
        // A required text can still be made of spaces, which Discord removes.
        if (type === "textInput") return [customId, ""]
        return refuse("is empty. Add `required: false` to it in setFields().")
      }
      return [customId, value]
    }),
  )
}
