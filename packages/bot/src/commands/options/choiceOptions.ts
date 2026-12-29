import type { ApplicationCommandOptionType } from "discord-api-types/v10"
import type { AutocompleteHandler } from "../../context/autocompleteContext.js"
import type { Localizations } from "../localizations.js"
import type { RetypedOption } from "./commandOption.js"
import { CommandOption } from "./commandOption.js"

/** A choice with a name to show. */
export interface OptionChoice<Value extends string | number = string | number> {
  /** Shown to the user, 100 characters at most. */
  name: string
  /** Received in `ctx.options`. A text has 100 characters at most. */
  value: Value
  /** Translations of the name. */
  nameLocalizations?: Localizations
}

/** A value shown as is, or a value with the name to show. */
export type OptionChoiceInput<Value extends string | number = string | number> =
  | Value
  | OptionChoice<Value>

/** Value of a choice. */
export type ChoiceValue<Choice> = Choice extends { value: infer Value } ? Value : Choice

/** An option that can suggest values: text and numbers. */
abstract class ChoiceOption<
  Kind extends "string" | "number",
  Input extends string | number,
  Name extends string,
  Value,
  Required extends boolean,
> extends CommandOption<Kind, Name, Value, Required> {
  /**
   * Only accepts these values, 25 at most. They become the type of the option.
   * @example
   * option.setChoices(["easy", "hard"])
   * option.setChoices([{ name: "Easy", value: 1 }, { name: "Hard", value: 2 }])
   */
  setChoices<const Choices extends readonly OptionChoiceInput<Input>[]>(
    choices: Choices,
  ): RetypedOption<Kind, Name, ChoiceValue<Choices[number]>, Required> {
    this.data.choices = choices.map((choice) => {
      if (typeof choice !== "object") return { name: String(choice), value: choice }
      const { name, value, nameLocalizations } = choice as OptionChoice
      return { name, value, ...(nameLocalizations && { name_localizations: nameLocalizations }) }
    })
    return this as unknown as RetypedOption<Kind, Name, ChoiceValue<Choices[number]>, Required>
  }

  /**
   * Suggests values while the user types. Users can still send another value: check it.
   * @param handler - Receives what was typed in `ctx.value`, and has 3 seconds to answer
   * @example
   * option.setAutocomplete((ctx) => cities.filter((city) => city.startsWith(ctx.value)))
   */
  setAutocomplete(handler: AutocompleteHandler<Input>): this {
    this.data.autocomplete = true
    this.autocomplete = handler
    return this
  }
}

/** A text option. */
export class StringOption<
  Name extends string = never,
  Value = string,
  Required extends boolean = false,
> extends ChoiceOption<"string", string, Name, Value, Required> {
  /** Shortest text accepted, from 0 to 6,000 characters. */
  setMinLength(length: number): this {
    this.data.min_length = length
    return this
  }

  /** Longest text accepted, from 1 to 6,000 characters. */
  setMaxLength(length: number): this {
    this.data.max_length = length
    return this
  }
}

/** A number option, whole or not. */
export class NumberOption<
  Name extends string = never,
  Value = number,
  Required extends boolean = false,
> extends ChoiceOption<"number", number, Name, Value, Required> {
  /** @internal */
  constructor(type: ApplicationCommandOptionType.Integer | ApplicationCommandOptionType.Number) {
    super(type)
  }

  /** Lowest value accepted. */
  setMinValue(value: number): this {
    this.data.min_value = value
    return this
  }

  /** Highest value accepted. */
  setMaxValue(value: number): this {
    this.data.max_value = value
    return this
  }
}
