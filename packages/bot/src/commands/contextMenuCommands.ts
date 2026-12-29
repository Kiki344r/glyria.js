import type { GlyriaClient, Message, PermissionName, User } from "@glyria/core"
import type {
  APIMessageApplicationCommandInteractionData,
  APIUserApplicationCommandInteractionData,
  RESTPostAPIContextMenuApplicationCommandsJSONBody,
} from "discord-api-types/v10"
import { ApplicationCommandType } from "discord-api-types/v10"
import { Guarded } from "../context/guards/guards.js"
import { ResolvedObjects } from "../context/resolvedObjects.js"
import type { InteractionInput, Route, RouteHandler } from "../context/route.js"
import type { ConfirmContext } from "../context/sessions/confirmContext.js"
import { requireHandler } from "./chatRoute.js"
import { MessageCommandContext, UserCommandContext } from "./commandContexts.js"
import type { CommandLocation, CommandSettings, InstallationType } from "./commandSettings.js"
import { toSettingsJSON } from "./commandSettings.js"
import type { Localizations } from "./localizations.js"
import { validateCommand } from "./validateCommand.js"

/** What the commands of the right click menu have in common. */
abstract class ContextMenuCommand extends Guarded {
  readonly kind = "command"
  /** Type of the command, as a number of Discord. */
  abstract readonly type: ApplicationCommandType.User | ApplicationCommandType.Message
  readonly #settings: CommandSettings = {}
  #name = ""
  #nameLocalizations: Localizations | undefined
  /** @internal */
  protected handler: RouteHandler | undefined
  /** @internal */
  protected confirmHandler: RouteHandler | undefined

  /** Name shown in Discord. */
  get name(): string {
    return this.#name
  }

  /**
   * Sets the name shown in the menu.
   * @param name - 32 characters at most. Capital letters and spaces are accepted
   */
  setName(name: string): this {
    this.#name = name
    return this
  }

  /** Translates the name. */
  setNameLocalizations(localizations: Localizations): this {
    this.#nameLocalizations = localizations
    return this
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
  toJSON(): RESTPostAPIContextMenuApplicationCommandsJSONBody {
    const json: RESTPostAPIContextMenuApplicationCommandsJSONBody = {
      type: this.type,
      name: this.name,
      ...(this.#nameLocalizations && { name_localizations: this.#nameLocalizations }),
      ...toSettingsJSON(this.name, this.#settings, this.guards.guildOnly),
    }
    validateCommand(json)
    return json
  }

  /** @internal */
  protected createRoute(
    menu: string,
    route: Pick<Route, "createContext"> & {
      readTarget(resolved: ResolvedObjects, id: string): User | Message
    },
  ): Route[] {
    const name = `${menu} command ${this.name}`
    return [
      {
        name,
        scopes: [{ name, guards: this.guards }],
        read: (client: GlyriaClient, interaction: InteractionInput) => {
          const data = interaction.data as
            | APIUserApplicationCommandInteractionData
            | APIMessageApplicationCommandInteractionData
          const resolved = new ResolvedObjects(client, interaction.guild_id, data.resolved)
          return { target: route.readTarget(resolved, data.target_id) }
        },
        createContext: route.createContext,
        execute: requireHandler(name, this.handler),
        onConfirm: this.confirmHandler,
      },
    ]
  }
}

/**
 * Defines a command of the menu shown by a right click on a user.
 * @example
 * import { GlyriaUserCommand } from "@glyria/bot"
 *
 * export default new GlyriaUserCommand()
 *   .setName("Show avatar")
 *   .execute(async (ctx) => {
 *     await ctx.reply(ctx.target.avatarUrl())
 *   })
 */
export class GlyriaUserCommand<InGuild extends boolean = false> extends ContextMenuCommand {
  readonly type: ApplicationCommandType.User = ApplicationCommandType.User

  /** Hides the command in direct messages, so that `ctx.guild` and `ctx.member` always exist. */
  setGuildOnly(): GlyriaUserCommand<true> {
    this.guards.guildOnly = true
    return this as unknown as GlyriaUserCommand<true>
  }

  /**
   * Sets the function called when someone uses the command.
   * @param handler - Receives a {@link UserCommandContext}
   */
  execute(handler: (ctx: UserCommandContext<InGuild>) => unknown): this {
    this.handler = handler
    return this
  }

  /**
   * Sets the function called when the user accepts `ctx.confirm()`, even after a restart.
   * @param handler - Receives a {@link ConfirmContext} that still has the `target`
   */
  onConfirm(handler: (ctx: ConfirmContext<{ target: User }, InGuild>) => unknown): this {
    this.confirmHandler = handler
    return this
  }

  /** @internal */
  toRoutes(): Route[] {
    return this.createRoute("user", {
      createContext: (init, input) => new UserCommandContext(init, input),
      readTarget: (resolved, id) => resolved.user(id),
    })
  }
}

/**
 * Defines a command of the menu shown by a right click on a message.
 * @example
 * import { GlyriaMessageCommand } from "@glyria/bot"
 *
 * export default new GlyriaMessageCommand()
 *   .setName("Count words")
 *   .execute(async (ctx) => {
 *     await ctx.info(`${ctx.target.content.split(/\s+/).length} words`)
 *   })
 */
export class GlyriaMessageCommand<InGuild extends boolean = false> extends ContextMenuCommand {
  readonly type: ApplicationCommandType.Message = ApplicationCommandType.Message

  /** Hides the command in direct messages, so that `ctx.guild` and `ctx.member` always exist. */
  setGuildOnly(): GlyriaMessageCommand<true> {
    this.guards.guildOnly = true
    return this as unknown as GlyriaMessageCommand<true>
  }

  /**
   * Sets the function called when someone uses the command.
   * @param handler - Receives a {@link MessageCommandContext}
   */
  execute(handler: (ctx: MessageCommandContext<InGuild>) => unknown): this {
    this.handler = handler
    return this
  }

  /**
   * Sets the function called when the user accepts `ctx.confirm()`, even after a restart.
   * @param handler - Receives a {@link ConfirmContext} that still has the `target`
   */
  onConfirm(handler: (ctx: ConfirmContext<{ target: Message }, InGuild>) => unknown): this {
    this.confirmHandler = handler
    return this
  }

  /** @internal */
  toRoutes(): Route[] {
    return this.createRoute("message", {
      createContext: (init, input) => new MessageCommandContext(init, input),
      readTarget: (resolved, id) => resolved.message(id),
    })
  }
}
