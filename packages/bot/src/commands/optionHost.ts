import type { Role, User } from "@glyria/core"
import { ApplicationCommandOptionType } from "discord-api-types/v10"
import { Guarded } from "../context/guards/guards.js"
import type { RouteHandler } from "../context/route.js"
import type { ConfirmContext } from "../context/sessions/confirmContext.js"
import type { CommandContext } from "./commandContexts.js"
import type { GlyriaCommand } from "./glyriaCommand.js"
import type { Localizations } from "./localizations.js"
import { NumberOption, StringOption } from "./options/choiceOptions.js"
import type { CommandOption, OptionKind, optionType } from "./options/commandOption.js"
import { AttachmentOption, BasicOption, ChannelOption } from "./options/otherOptions.js"
import type { Subcommand } from "./subcommand.js"
import type { TextFields } from "./textFields.js"

/** Options before any is added. */
export type NoOptions = Record<never, never>

/** Shows the result of an intersection as one object. */
type Flatten<Value> = { [Key in keyof Value]: Value[Key] }

/** Adds an option to those already known. */
type AddOption<Options, Option extends CommandOption> = Flatten<
  Options & {
    [Name in Option[typeof optionType]["name"]]: Option[typeof optionType]["required"] extends true
      ? Option[typeof optionType]["value"]
      : Option[typeof optionType]["value"] | undefined
  }
>

/** Classes that have options, to give them the type of the options added. */
interface OptionHosts<Options extends object, InGuild extends boolean> {
  command: GlyriaCommand<Options, InGuild>
  subcommand: Subcommand<Options, InGuild>
}

/** The same command or subcommand, with one more option in `ctx.options`. */
export type WithOption<
  Host extends keyof OptionHosts<object, boolean>,
  Options extends object,
  InGuild extends boolean,
  Option extends CommandOption,
> = OptionHosts<AddOption<Options, Option>, InGuild>[Host]

/** What slash commands and their subcommands have in common: a description, options, handlers. */
export abstract class OptionHost<
  Host extends keyof OptionHosts<object, boolean>,
  Options extends object,
  InGuild extends boolean,
> extends Guarded {
  /** @internal */
  protected readonly text: TextFields = { name: "", description: "" }
  /** @internal */
  protected readonly options: CommandOption[] = []
  /** @internal */
  protected handler: RouteHandler | undefined
  /** @internal */
  protected confirmHandler: RouteHandler | undefined

  /** Name shown in Discord. */
  get name(): string {
    return this.text.name
  }

  /**
   * Sets the name shown in Discord.
   * @param name - Lowercase letters, digits, `-` and `_`, 32 characters at most
   */
  setName(name: string): this {
    this.text.name = name
    return this
  }

  /**
   * Sets the text shown under the name.
   * @param description - 100 characters at most
   */
  setDescription(description: string): this {
    this.text.description = description
    return this
  }

  /**
   * Translates the name.
   * @example
   * command.setNameLocalizations({ fr: "bannir" })
   */
  setNameLocalizations(localizations: Localizations): this {
    this.text.nameLocalizations = localizations
    return this
  }

  /** Translates the description. */
  setDescriptionLocalizations(localizations: Localizations): this {
    this.text.descriptionLocalizations = localizations
    return this
  }

  /**
   * Adds a text option.
   * @param build - Receives the option to complete, and returns it
   * @example
   * command.addStringOption((option) =>
   *   option.setName("level").setDescription("Difficulty").setChoices(["easy", "hard"]),
   * )
   */
  addStringOption<Option extends CommandOption<"string">>(
    build: (option: StringOption) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new StringOption(ApplicationCommandOptionType.String)))
  }

  /**
   * Adds a whole number option.
   * @param build - Receives the option to complete, and returns it
   */
  addIntegerOption<Option extends CommandOption<"number">>(
    build: (option: NumberOption) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new NumberOption(ApplicationCommandOptionType.Integer)))
  }

  /**
   * Adds a number option, which can have decimals.
   * @param build - Receives the option to complete, and returns it
   */
  addNumberOption<Option extends CommandOption<"number">>(
    build: (option: NumberOption) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new NumberOption(ApplicationCommandOptionType.Number)))
  }

  /**
   * Adds a true or false option.
   * @param build - Receives the option to complete, and returns it
   */
  addBooleanOption<Option extends CommandOption<"basic">>(
    build: (option: BasicOption<never, boolean>) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new BasicOption(ApplicationCommandOptionType.Boolean)))
  }

  /**
   * Adds a user option. `ctx.memberOf()` gives the member behind the user.
   * @param build - Receives the option to complete, and returns it
   * @example
   * command.addUserOption((option) =>
   *   option.setName("user").setDescription("Who to ban").setRequired(),
   * )
   */
  addUserOption<Option extends CommandOption<"basic">>(
    build: (option: BasicOption<never, User>) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new BasicOption(ApplicationCommandOptionType.User)))
  }

  /**
   * Adds a channel option.
   * @param build - Receives the option to complete, and returns it
   */
  addChannelOption<Option extends CommandOption<"channel">>(
    build: (option: ChannelOption) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new ChannelOption(ApplicationCommandOptionType.Channel)))
  }

  /**
   * Adds a role option.
   * @param build - Receives the option to complete, and returns it
   */
  addRoleOption<Option extends CommandOption<"basic">>(
    build: (option: BasicOption<never, Role>) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new BasicOption(ApplicationCommandOptionType.Role)))
  }

  /**
   * Adds an option that accepts a user or a role. Use `instanceof Role` to tell them apart.
   * @param build - Receives the option to complete, and returns it
   */
  addMentionableOption<Option extends CommandOption<"basic">>(
    build: (option: BasicOption<never, User | Role>) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new BasicOption(ApplicationCommandOptionType.Mentionable)))
  }

  /**
   * Adds a file option.
   * @param build - Receives the option to complete, and returns it
   */
  addAttachmentOption<Option extends CommandOption<"attachment">>(
    build: (option: AttachmentOption) => Option,
  ): WithOption<Host, Options, InGuild, Option> {
    return this.#add(build(new AttachmentOption(ApplicationCommandOptionType.Attachment)))
  }

  /**
   * Sets the function called when someone uses the command. Add the options before it, so that
   * `ctx.options` knows them.
   * @param handler - Receives a {@link CommandContext}
   */
  execute(handler: (ctx: CommandContext<Options, InGuild>) => unknown): this {
    this.handler = handler
    return this
  }

  /**
   * Sets the function called when the user accepts `ctx.confirm()`, even after a restart.
   * @param handler - Receives a {@link ConfirmContext} that still has the `options`
   */
  onConfirm(handler: (ctx: ConfirmContext<{ options: Options }, InGuild>) => unknown): this {
    this.confirmHandler = handler
    return this
  }

  #add<Option extends CommandOption<OptionKind>>(
    option: Option,
  ): WithOption<Host, Options, InGuild, Option> {
    if (!option?.data) {
      throw new TypeError(
        `The function given to add an option to "${this.name}" must return the option: (option) => option.setName("…").`,
      )
    }
    this.options.push(option)
    return this as unknown as WithOption<Host, Options, InGuild, Option>
  }
}
