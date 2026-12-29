import type { AutocompleteChoice, InteractionKey } from "@glyria/core"
import { InteractionResponder } from "@glyria/core"
import type {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteraction,
  APIInteraction,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10"
import { ApplicationCommandType, InteractionType } from "discord-api-types/v10"
import { findSubcommand } from "../commands/options/readOptions.js"
import type { GlyriaComponentType } from "../components/componentTypes.js"
import { componentTypeName, messageComponentTypes } from "../components/componentTypes.js"
import { AutocompleteContext } from "../context/autocompleteContext.js"
import { checkAccess, startCooldowns } from "../context/guards/checkGuards.js"
import { Refusal } from "../context/refusal.js"
import type { ReplyContext } from "../context/replyContext.js"
import type { ContextInit, Route, RouteHandler, Services } from "../context/route.js"
import { reservedPrefix } from "../context/sessions/sessionId.js"
import { userTexts } from "../context/userTexts.js"
import { ComponentRoutes } from "./componentRoutes.js"
import type { AnyCommand, AnyComponent } from "./handler.js"
import { HandlerError } from "./handlerError.js"
import { NoticeContext } from "./noticeContext.js"
import { handleSessionClick } from "./sessionClick.js"

/** Time during which an interaction can be received again, after a restart. */
const repeatLifetime = 10_000
const maxChoices = 25
const maxChoiceName = 100

/** What the interactions are given to. */
export interface RouterOptions extends Services {
  commands: readonly AnyCommand[]
  components: readonly AnyComponent[]
  /** Whether the bot also reads interactions by itself: then an unknown component is not an error. */
  readsInteractions: boolean
}

/** Name of a command and its subcommand, as in {@link Route.name}. */
const commandRouteName = ({
  data,
}: APIApplicationCommandInteraction | APIApplicationCommandAutocompleteInteraction): string => {
  if (data.type === ApplicationCommandType.User) return `user command ${data.name}`
  if (data.type === ApplicationCommandType.Message) return `message command ${data.name}`
  const options = "options" in data ? data.options : undefined
  return [`/${data.name}`, ...findSubcommand(options).path].join(" ")
}

const typeOfComponent = (
  interaction: APIMessageComponentInteraction | APIModalSubmitInteraction,
): GlyriaComponentType | undefined => {
  if (interaction.type === InteractionType.ModalSubmit) return "modal"
  const found = Object.entries(messageComponentTypes).find(
    ([, type]) => type === interaction.data.component_type,
  )
  return found?.[0] as GlyriaComponentType | undefined
}

/** Gives each interaction to its command or component. */
export class InteractionRouter {
  readonly #options: RouterOptions
  /** Every route, by name. */
  readonly #routes: ReadonlyMap<string, Route>
  readonly #components: ComponentRoutes

  /** @throws When a definition is not complete, or used twice */
  constructor(options: RouterOptions) {
    this.#options = options
    const names = new Set<string>()
    const commands = options.commands.flatMap((command) => {
      // Refuses what Discord would refuse, long before the next deploy.
      command.toJSON()
      const name = `${command.type} ${command.name}`
      if (names.has(name)) {
        throw new TypeError(`Two commands are named "${command.name}". Rename one of them.`)
      }
      names.add(name)
      return command.toRoutes()
    })
    const components = options.components.map((component) => component.toRoute())
    this.#components = new ComponentRoutes(components)
    this.#routes = new Map([...commands, ...components].map((route) => [route.name, route]))
  }

  /**
   * Runs the handler of an interaction, and responds when it fails.
   * @throws What the developer must know
   */
  async handle(interaction: APIInteraction, shardId: number): Promise<void> {
    switch (interaction.type) {
      case InteractionType.ApplicationCommandAutocomplete:
        return this.#autocomplete(interaction, shardId)
      case InteractionType.ApplicationCommand:
        if (await this.#isRepeated(interaction)) return
        return this.#command(interaction, shardId)
      case InteractionType.MessageComponent:
      case InteractionType.ModalSubmit:
        if (await this.#isRepeated(interaction)) return
        return this.#component(interaction, shardId)
    }
  }

  /** A restart can deliver an interaction twice, and a member must not be banned twice. */
  async #isRepeated({ id }: APIInteraction): Promise<boolean> {
    const { store } = this.#options.client
    return !(await store.setIfAbsent(`glyria:interaction:${id}`, 1, { ttl: repeatLifetime }))
  }

  async #command(interaction: APIApplicationCommandInteraction, shardId: number): Promise<void> {
    const name = commandRouteName(interaction)
    const route = this.#routes.get(name)
    if (route) return this.#run(route, this.#init(interaction, shardId, route))
    if (this.#options.readsInteractions) return
    await this.#notify(interaction, shardId, userTexts.unknownCommand)
    throw new Error(
      `Discord sent ${name}, which no file of src/commands/ defines. It was probably renamed or removed: run \`glyria deploy\` to update Discord.`,
    )
  }

  async #component(
    interaction: APIMessageComponentInteraction | APIModalSubmitInteraction,
    shardId: number,
  ): Promise<void> {
    const { custom_id: customId } = interaction.data
    if (customId.startsWith(reservedPrefix)) return this.#session(interaction, shardId, customId)
    const type = typeOfComponent(interaction)
    const route = type && (this.#components.find(type, customId) ?? this.#opener(type, customId))
    if (route) return this.#run(route, this.#init(interaction, shardId, route))
    if (this.#options.readsInteractions) return
    await this.#notify(interaction, shardId, userTexts.unknownComponent)
    throw new Error(this.#explainUnknown(interaction, customId))
  }

  /** A button without a component of its own opens the modal that has its custom ID. */
  #opener(type: GlyriaComponentType, customId: string): Route | undefined {
    if (type !== "button" && type !== "menuItem") return undefined
    return this.#components.find("modal", customId)?.opener
  }

  #explainUnknown(
    interaction: APIMessageComponentInteraction | APIModalSubmitInteraction,
    customId: string,
  ): string {
    const type =
      interaction.type === InteractionType.ModalSubmit
        ? "modal"
        : componentTypeName(interaction.data.component_type)
    const received = `Nothing handles the ${type} with the custom ID "${customId}".`
    const types: GlyriaComponentType[] = [
      ...(Object.keys(messageComponentTypes) as GlyriaComponentType[]),
      "modal",
    ]
    const modal = this.#components.find("modal", customId)
    if (modal && (type === "button" || type === "menuItem")) {
      return `${received} The modal "${modal.pattern.id}" has the same ID: add .setTitle() and .setFields() to it, and the ${type} opens it.`
    }
    const others = types.flatMap((other) => this.#components.find(other, customId) ?? [])
    return others[0]
      ? `${received} The component "${others[0].pattern.id}" is a ${others[0].type}: use .setType("${type}") on it, or change the ID.`
      : `${received} Create a file in src/components/ with \`new GlyriaComponent().setId("${customId}").setType("${type}")\`.`
  }

  async #session(interaction: InteractionKey, shardId: number, customId: string): Promise<void> {
    const init = this.#init(interaction, shardId, unknownRoute)
    const notice = new NoticeContext(init)
    let confirmed: Awaited<ReturnType<typeof handleSessionClick>>
    try {
      confirmed = await handleSessionClick(init, notice, customId, this.#routes)
    } catch (error) {
      return this.#fail("ctx.confirm() or ctx.paginate()", notice, error)
    }
    if (!confirmed) return
    const { route, context } = confirmed
    // The rights of the user can have changed since the question.
    await this.#execute(route, context, route.onConfirm ?? route.execute, () =>
      checkAccess(context, route.scopes),
    )
  }

  async #run(route: Route, init: ContextInit): Promise<void> {
    let context: ReplyContext
    try {
      context = route.createContext(
        init,
        route.read(init.client, init.interaction as never) as never,
      )
    } catch (error) {
      return this.#fail(route.name, new NoticeContext(init), error)
    }
    await this.#execute(route, context, route.execute, async () => {
      await checkAccess(context, route.scopes)
      await startCooldowns(context, route.scopes)
    })
  }

  async #execute(
    route: Route,
    context: ReplyContext,
    handler: RouteHandler,
    check: () => Promise<void>,
  ): Promise<void> {
    const { replies } = context
    replies.deferLater()
    let responded: boolean
    try {
      await check()
      await handler(context as never)
      responded = await replies.finish()
    } catch (error) {
      return this.#fail(route.name, context, error)
    }
    if (!responded) {
      console.warn(
        `${route.name} finished without a response, so Discord shows an error to the user. Call ctx.reply() or ctx.success() in its handler.`,
      )
    }
  }

  /** Tells the user that it did not work, and the developer why. */
  async #fail(name: string, context: ReplyContext, error: unknown): Promise<void> {
    const refused = error instanceof Refusal
    const options = context.replies.replacesNext && !refused ? {} : { ephemeral: true }
    try {
      await context.error(refused ? error.message : userTexts.failed, options)
    } catch (failure) {
      // The first error explains more than the response that failed after it.
      if (refused) throw new HandlerError(name, failure)
    }
    if (!refused) throw new HandlerError(name, error)
  }

  async #autocomplete(
    interaction: APIApplicationCommandAutocompleteInteraction,
    shardId: number,
  ): Promise<void> {
    const name = commandRouteName(interaction)
    const route = this.#routes.get(name)
    const { options } = findSubcommand(interaction.data.options)
    const focused = options.find((option) => "focused" in option && option.focused)
    const handler = route?.autocomplete?.get(focused?.name ?? "")
    if (!route || !focused || !handler) {
      if (this.#options.readsInteractions) return
      throw new Error(
        `Discord asked for suggestions for ${name}, option "${focused?.name}", which has no setAutocomplete(). Run \`glyria deploy\` to update Discord.`,
      )
    }
    const init = this.#init(interaction, shardId, route)
    const values = Object.fromEntries(options.map((option) => [option.name, option.value]))
    const context = new AutocompleteContext(init, String(focused.value), values)
    const responder = new InteractionResponder(init.client, interaction)
    try {
      await checkAccess(context, route.scopes)
      const choices = await handler(context)
      await responder.autocomplete(
        choices.slice(0, maxChoices).map((choice): AutocompleteChoice => {
          if (typeof choice === "object") return choice
          return { name: String(choice).slice(0, maxChoiceName), value: choice }
        }),
      )
    } catch (error) {
      await responder.autocomplete([]).catch(() => {})
      if (!(error instanceof Refusal)) {
        throw new HandlerError(`The suggestions of ${name}, option "${focused.name}",`, error)
      }
    }
  }

  /** Responds to an interaction nobody handles. */
  async #notify(interaction: InteractionKey, shardId: number, text: string): Promise<void> {
    const context = new NoticeContext(this.#init(interaction, shardId, unknownRoute))
    // The developer is told anyway, by the error that follows.
    await context.error(text, { ephemeral: true }).catch(() => {})
  }

  #init(interaction: InteractionKey, shardId: number, route: Route): ContextInit {
    const { client, theme } = this.#options
    return { client, theme, interaction, shardId, route }
  }
}

/** Route of an interaction before its handler is known. */
const unknownRoute: Route = {
  name: "",
  scopes: [],
  read: () => ({}),
  createContext: (init) => new NoticeContext(init),
  execute: () => {},
  onConfirm: undefined,
}
