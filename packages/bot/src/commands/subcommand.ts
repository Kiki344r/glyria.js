import type {
  APIApplicationCommandSubcommandGroupOption,
  APIApplicationCommandSubcommandOption,
} from "discord-api-types/v10"
import { ApplicationCommandOptionType } from "discord-api-types/v10"
import type { GuardScope, Route } from "../context/route.js"
import { createChatRoute } from "./chatRoute.js"
import type { Localizations } from "./localizations.js"
import type { NoOptions } from "./optionHost.js"
import { OptionHost } from "./optionHost.js"
import { toOptionJSON } from "./options/commandOption.js"
import type { TextFields } from "./textFields.js"
import { toTextJSON } from "./textFields.js"

/** A subcommand of a {@link GlyriaCommand}, with its own options and handler. */
export class Subcommand<
  Options extends object = object,
  InGuild extends boolean = boolean,
> extends OptionHost<"subcommand", Options, InGuild> {
  /** Refuses direct messages, so that `ctx.guild` and `ctx.member` always exist. */
  setGuildOnly(): Subcommand<Options, true> {
    this.guards.guildOnly = true
    return this as unknown as Subcommand<Options, true>
  }

  /** @internal */
  toJSON(): APIApplicationCommandSubcommandOption {
    return {
      type: ApplicationCommandOptionType.Subcommand,
      ...toTextJSON(this.text),
      ...(this.options.length > 0 && { options: this.options.map(toOptionJSON) }),
    }
  }

  /**
   * @internal
   * @param parent - Path before the subcommand, such as `/role`
   */
  toRoute(parent: string, scopes: readonly GuardScope[]): Route {
    return createChatRoute({
      name: `${parent} ${this.name}`,
      scopes,
      guards: this.guards,
      options: this.options,
      execute: this.handler,
      onConfirm: this.confirmHandler,
    })
  }
}

/** A subcommand, whatever its options are. */
export type AnySubcommand = Pick<Subcommand, "name" | "toJSON" | "toRoute">

/** A group of subcommands of a {@link GlyriaCommand}. */
export class SubcommandGroup<InGuild extends boolean = boolean> {
  readonly #text: TextFields = { name: "", description: "" }
  readonly #subcommands: AnySubcommand[] = []

  /** Name shown in Discord. */
  get name(): string {
    return this.#text.name
  }

  /**
   * Sets the name shown in Discord.
   * @param name - Lowercase letters, digits, `-` and `_`, 32 characters at most
   */
  setName(name: string): this {
    this.#text.name = name
    return this
  }

  /**
   * Sets the description, required by Discord.
   * @param description - 100 characters at most
   */
  setDescription(description: string): this {
    this.#text.description = description
    return this
  }

  /** Translates the name. */
  setNameLocalizations(localizations: Localizations): this {
    this.#text.nameLocalizations = localizations
    return this
  }

  /** Translates the description. */
  setDescriptionLocalizations(localizations: Localizations): this {
    this.#text.descriptionLocalizations = localizations
    return this
  }

  /**
   * Adds a subcommand.
   * @param build - Receives the subcommand to complete, and returns it
   */
  addSubcommand(build: (subcommand: Subcommand<NoOptions, InGuild>) => AnySubcommand): this {
    this.#subcommands.push(build(new Subcommand()))
    return this
  }

  /** @internal */
  toJSON(): APIApplicationCommandSubcommandGroupOption {
    return {
      type: ApplicationCommandOptionType.SubcommandGroup,
      ...toTextJSON(this.#text),
      options: this.#subcommands.map((subcommand) => subcommand.toJSON()),
    }
  }

  /** @internal */
  toRoutes(parent: string, scopes: readonly GuardScope[]): Route[] {
    return this.#subcommands.map((subcommand) =>
      subcommand.toRoute(`${parent} ${this.name}`, scopes),
    )
  }
}
