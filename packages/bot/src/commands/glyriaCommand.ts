import type { PermissionName } from "@glyria/core"
import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord-api-types/v10"
import { ApplicationCommandType } from "discord-api-types/v10"
import type { Route } from "../context/route.js"
import { createChatRoute } from "./chatRoute.js"
import type { CommandLocation, CommandSettings, InstallationType } from "./commandSettings.js"
import { toSettingsJSON } from "./commandSettings.js"
import type { NoOptions } from "./optionHost.js"
import { OptionHost } from "./optionHost.js"
import { toOptionJSON } from "./options/commandOption.js"
import type { AnySubcommand } from "./subcommand.js"
import { Subcommand, SubcommandGroup } from "./subcommand.js"
import { toTextJSON } from "./textFields.js"
import { validateCommand } from "./validateCommand.js"

/** Options of a command, by name, deduced from its definition. */
export type CommandOptions<Command> =
  Command extends OptionHost<"command", infer Options, boolean> ? Options : never

/**
 * Defines a slash command. Each file of `src/commands/` exports one.
 * @typeParam Options - Options added so far
 * @typeParam InGuild - `true` after `setGuildOnly()`
 * @example
 * import { GlyriaCommand } from "@glyria/bot"
 *
 * export default new GlyriaCommand()
 *   .setName("ban")
 *   .setDescription("Ban a member")
 *   .setGuildOnly()
 *   .requirePermissions(["BanMembers"])
 *   .addUserOption((option) => option.setName("user").setDescription("Who to ban").setRequired())
 *   .addStringOption((option) => option.setName("reason").setDescription("Why"))
 *   .execute(async (ctx) => {
 *     const { user, reason } = ctx.options
 *     await ctx.guild.members.ban(user.id, reason)
 *     await ctx.success(`${user} was banned.`)
 *   })
 */
export class GlyriaCommand<
  Options extends object = NoOptions,
  InGuild extends boolean = false,
> extends OptionHost<"command", Options, InGuild> {
  readonly kind = "command"
  /** Type of the command, as a number of Discord. */
  readonly type: ApplicationCommandType.ChatInput = ApplicationCommandType.ChatInput
  readonly #settings: CommandSettings = {}
  readonly #children: (AnySubcommand | SubcommandGroup)[] = []

  /**
   * Adds a subcommand, such as `/role add`. A command with subcommands cannot be used alone, so it
   * has neither options nor `execute()`.
   * @param build - Receives the subcommand to complete, and returns it
   * @example
   * new GlyriaCommand()
   *   .setName("role")
   *   .setDescription("Manage roles")
   *   .setGuildOnly()
   *   .addSubcommand((subcommand) =>
   *     subcommand
   *       .setName("add")
   *       .setDescription("Give a role")
   *       .addUserOption((option) => option.setName("user").setDescription("Who").setRequired())
   *       .addRoleOption((option) => option.setName("role").setDescription("Which").setRequired())
   *       .execute(async (ctx) => {
   *         const { user, role } = ctx.options
   *         await ctx.guild.members.addRole(user.id, role.id)
   *         await ctx.success(`${user} has the role ${role}.`)
   *       }),
   *   )
   */
  addSubcommand(build: (subcommand: Subcommand<NoOptions, InGuild>) => AnySubcommand): this {
    this.#children.push(build(new Subcommand()))
    return this
  }

  /**
   * Adds a group of subcommands, such as `/settings logs enable`.
   * @param build - Receives the group to complete, and returns it
   */
  addSubcommandGroup(build: (group: SubcommandGroup<InGuild>) => SubcommandGroup<InGuild>): this {
    this.#children.push(build(new SubcommandGroup()) as SubcommandGroup)
    return this
  }

  /**
   * Hides the command in direct messages, so that `ctx.guild` and `ctx.member` always exist. Call it
   * before `addSubcommand()` and `execute()`.
   */
  setGuildOnly(): GlyriaCommand<Options, true> {
    this.guards.guildOnly = true
    return this as unknown as GlyriaCommand<Options, true>
  }

  /**
   * Hides the command from members without these permissions. Each server can then choose who uses
   * it, in its integration settings. An empty list only shows it to administrators.
   *
   * To always check a permission, use `requirePermissions()`.
   */
  setDefaultPermissions(permissions: readonly PermissionName[]): this {
    this.#settings.defaultPermissions = permissions
    return this
  }

  /**
   * Chooses where the command can be used. `PrivateChannel` needs the `UserInstall` installation.
   * For servers only, use `setGuildOnly()`.
   * @param locations - `Guild`, `BotDM` and `PrivateChannel`. Everywhere by default
   */
  setLocations(locations: readonly CommandLocation[]): this {
    this.#settings.locations = locations
    return this
  }

  /**
   * Chooses for which installations of the application the command exists.
   * @param types - `GuildInstall` and `UserInstall`. Those of the application by default
   */
  setInstallationTypes(types: readonly InstallationType[]): this {
    this.#settings.installationTypes = types
    return this
  }

  /** Marks the command as age-restricted: adults only, in age-restricted channels. */
  setNsfw(nsfw: boolean = true): this {
    this.#settings.nsfw = nsfw
    return this
  }

  /**
   * Command in the format of Discord, as sent by `glyria deploy`.
   * @throws When Discord would refuse it, with everything to fix
   */
  toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody {
    const options = [
      ...this.#children.map((child) => child.toJSON()),
      ...this.options.map(toOptionJSON),
    ]
    const json: RESTPostAPIChatInputApplicationCommandsJSONBody = {
      type: this.type,
      ...toTextJSON(this.text),
      ...(options.length > 0 && { options }),
      ...toSettingsJSON(`/${this.name}`, this.#settings, this.guards.guildOnly),
    }
    validateCommand(json)
    return json
  }

  /** @internal */
  toRoutes(): Route[] {
    const name = `/${this.name}`
    if (this.#children.length > 0) {
      if (this.handler) {
        throw new TypeError(
          `${name} has subcommands, so nobody can use it alone. Remove its .execute().`,
        )
      }
      const scopes = [{ name, guards: this.guards }]
      return this.#children.flatMap((child) =>
        child instanceof SubcommandGroup
          ? child.toRoutes(name, scopes)
          : child.toRoute(name, scopes),
      )
    }
    return [
      createChatRoute({
        name,
        scopes: [],
        guards: this.guards,
        options: this.options,
        execute: this.handler,
        onConfirm: this.confirmHandler,
      }),
    ]
  }
}
