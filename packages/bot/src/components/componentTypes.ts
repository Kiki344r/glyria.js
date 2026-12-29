import type { AnyChannel, Attachment, Role, User } from "@glyria/core"
import { ComponentType } from "discord-api-types/v10"

/** Values received from a select menu, by the function that makes it. */
export interface SelectValues {
  stringSelect: string
  userSelect: User
  roleSelect: Role
  mentionableSelect: User | Role
  channelSelect: AnyChannel
}

/** Values received from the fields of a modal, by the function that makes them. */
export interface ModalFieldValues {
  textInput: string
  stringSelect: string[]
  userSelect: User[]
  roleSelect: Role[]
  mentionableSelect: (User | Role)[]
  channelSelect: AnyChannel[]
  fileUpload: Attachment[]
  radioGroup: string
  checkboxGroup: string[]
  checkbox: boolean
  colorPicker: number
}

/** Types of field that are left empty when they are not required. The others give a list. */
type OptionalFieldType = "textInput" | "radioGroup" | "colorPicker"

/** Type of a field of a modal. `?` marks a field with `required: false`. */
export type ModalFieldType = keyof ModalFieldValues | `${OptionalFieldType}?`

/** Fields of a modal: their type, by `customId`. */
export type ModalFields = Readonly<Record<string, ModalFieldType>>

/** Value of a field of a modal, by its type. */
export type ModalFieldValue<Type extends ModalFieldType> = Type extends keyof ModalFieldValues
  ? ModalFieldValues[Type]
  : Type extends `${infer Required extends OptionalFieldType}?`
    ? ModalFieldValues[Required] | undefined
    : never

/** Number used by Discord for each type of field. */
export const fieldTypes: Readonly<Record<keyof ModalFieldValues, ComponentType>> = {
  textInput: ComponentType.TextInput,
  stringSelect: ComponentType.StringSelect,
  userSelect: ComponentType.UserSelect,
  roleSelect: ComponentType.RoleSelect,
  mentionableSelect: ComponentType.MentionableSelect,
  channelSelect: ComponentType.ChannelSelect,
  fileUpload: ComponentType.FileUpload,
  radioGroup: ComponentType.RadioGroup,
  checkboxGroup: ComponentType.CheckboxGroup,
  checkbox: ComponentType.Checkbox,
  colorPicker: ComponentType.ColorPicker,
}

/** What a component can be, named after the function that makes it. */
export type GlyriaComponentType = "button" | "menuItem" | "modal" | keyof SelectValues

/** Number used by Discord for each type of component of a message. */
export const messageComponentTypes: Readonly<
  Record<Exclude<GlyriaComponentType, "modal">, ComponentType>
> = {
  button: ComponentType.Button,
  menuItem: ComponentType.MenuActionItem,
  stringSelect: ComponentType.StringSelect,
  userSelect: ComponentType.UserSelect,
  roleSelect: ComponentType.RoleSelect,
  mentionableSelect: ComponentType.MentionableSelect,
  channelSelect: ComponentType.ChannelSelect,
}

/** Name of a type of component received from Discord. */
export const componentTypeName = (type: ComponentType): string =>
  Object.entries(messageComponentTypes).find(([, known]) => known === type)?.[0] ??
  `component of type ${type}`
