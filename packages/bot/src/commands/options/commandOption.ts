import type {
  APIApplicationCommandBasicOption,
  APIApplicationCommandOptionChoice,
  ApplicationCommandOptionType,
  ChannelType,
  FileUploadType,
} from "discord-api-types/v10"
import type { AutocompleteHandler } from "../../context/autocompleteContext.js"
import type { Localizations } from "../localizations.js"
import type { AttachmentOption, BasicOption, ChannelOption } from "./otherOptions.js"
import type { NumberOption, StringOption } from "./choiceOptions.js"

/** Every field an option can have. Checked by `validateCommand()`, all together. */
export interface OptionData {
  type: ApplicationCommandOptionType
  name: string
  name_localizations?: Localizations
  description: string
  description_localizations?: Localizations
  required?: boolean
  choices?: APIApplicationCommandOptionChoice<string | number>[]
  autocomplete?: boolean
  min_value?: number
  max_value?: number
  min_length?: number
  max_length?: number
  channel_types?: ChannelType[]
  file_types?: FileUploadType[]
}

/** What an option adds to `ctx.options`. Only exists for the compiler. */
export declare const optionType: unique symbol

/** Classes of options, to give another type to the same option. */
interface OptionKinds<Name extends string, Value, Required extends boolean> {
  string: StringOption<Name, Value, Required>
  number: NumberOption<Name, Value, Required>
  channel: ChannelOption<Name, Value, Required>
  attachment: AttachmentOption<Name, Value, Required>
  basic: BasicOption<Name, Value, Required>
}

/** Kind of option, by what it accepts. */
export type OptionKind = keyof OptionKinds<never, never, never>

/** The same option, with another name, value or requirement. */
export type RetypedOption<
  Kind extends OptionKind,
  Name extends string,
  Value,
  Required extends boolean,
> = OptionKinds<Name, Value, Required>[Kind]

/** What every option of a slash command has. */
export abstract class CommandOption<
  Kind extends OptionKind = OptionKind,
  Name extends string = string,
  Value = unknown,
  Required extends boolean = boolean,
> {
  /** @internal */
  declare readonly [optionType]: { kind: Kind; name: Name; value: Value; required: Required }
  /** @internal */
  readonly data: OptionData
  /** @internal */
  autocomplete: AutocompleteHandler | undefined

  /** @internal */
  constructor(type: ApplicationCommandOptionType) {
    this.data = { type, name: "", description: "" }
  }

  /**
   * Sets the name, used in Discord and in `ctx.options`.
   * @param name - Lowercase letters, digits, `-` and `_`, 32 characters at most
   */
  setName<const NewName extends string>(
    name: NewName,
  ): RetypedOption<Kind, NewName, Value, Required> {
    this.data.name = name
    return this as unknown as RetypedOption<Kind, NewName, Value, Required>
  }

  /**
   * Sets the text shown under the name.
   * @param description - 100 characters at most
   */
  setDescription(description: string): this {
    this.data.description = description
    return this
  }

  /** Whether the user must fill it in. Optional by default. Required options come first. */
  setRequired<const NewRequired extends boolean = true>(
    required?: NewRequired,
  ): RetypedOption<Kind, Name, Value, NewRequired> {
    this.data.required = required ?? true
    return this as unknown as RetypedOption<Kind, Name, Value, NewRequired>
  }

  /** Translates the name. `ctx.options` keeps the default one. */
  setNameLocalizations(localizations: Localizations): this {
    this.data.name_localizations = localizations
    return this
  }

  /** Translates the description. */
  setDescriptionLocalizations(localizations: Localizations): this {
    this.data.description_localizations = localizations
    return this
  }
}

/** Data of an option in the format of Discord. */
export const toOptionJSON = (option: CommandOption): APIApplicationCommandBasicOption =>
  // The methods of each class only set the fields of its type.
  option.data as APIApplicationCommandBasicOption
