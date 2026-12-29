import type { Encodable, GlyriaClient } from "@glyria/core"
import type {
  APILabelComponent,
  APIMessageComponentInteractionData,
  APIModalInteractionResponseCallbackData,
  APIModalSubmission,
  APITextDisplayComponent,
  APIMessageSelectMenuInteractionData,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { requireHandler } from "../commands/chatRoute.js"
import { Guarded } from "../context/guards/guards.js"
import type { ResolvedData } from "../context/resolvedObjects.js"
import { ResolvedObjects } from "../context/resolvedObjects.js"
import type { InteractionInput, Route, RouteHandler } from "../context/route.js"
import type { ConfirmContext } from "../context/sessions/confirmContext.js"
import { modal } from "../messages/modal/modal.js"
import type { FieldsOfAll } from "../messages/modal/modalField.js"
import type { MessageBuilder } from "../messages/shared/builder.js"
import { ButtonContext, ModalContext, SelectContext } from "./componentContexts.js"
import type {
  GlyriaComponentType,
  ModalFields,
  ModalFieldValue,
  SelectValues,
} from "./componentTypes.js"
import { messageComponentTypes } from "./componentTypes.js"
import type { ComponentParams } from "./idPattern.js"
import { IdPattern } from "./idPattern.js"
import { definitionsOf, readFields } from "./readFields.js"

/** What a component receives, besides its context. */
export type ComponentInput<
  Type extends GlyriaComponentType,
  Id extends string,
  Fields extends ModalFields,
> = {
  /** Parameters read from the custom ID. */
  readonly params: ComponentParams<Id>
} & (Type extends "modal"
  ? { readonly fields: { [Name in keyof Fields]: ModalFieldValue<Fields[Name]> } }
  : Type extends keyof SelectValues
    ? { readonly values: readonly SelectValues[Type][] }
    : object)

/** Context of a component, by its type. */
export type ComponentContextOf<
  Type extends GlyriaComponentType,
  Id extends string,
  Fields extends ModalFields,
  InGuild extends boolean,
> = Type extends "modal"
  ? ModalContext<
      ComponentParams<Id>,
      { [Name in keyof Fields]: ModalFieldValue<Fields[Name]> },
      InGuild
    >
  : Type extends keyof SelectValues
    ? SelectContext<ComponentParams<Id>, SelectValues[Type], InGuild>
    : ButtonContext<ComponentParams<Id>, InGuild>

/** Route of a component, with what is needed to find it. */
export interface ComponentRoute extends Route {
  readonly type: GlyriaComponentType
  readonly pattern: IdPattern
  /** Shows the form of a modal, when a button has its custom ID. */
  readonly opener?: Route
}

/** What a modal shows: labels around its fields, and texts. */
type ModalContent = Encodable<APILabelComponent | APITextDisplayComponent>

/** Values chosen in a select menu. */
const readValues = (
  data: APIMessageSelectMenuInteractionData,
  resolved: ResolvedObjects,
): unknown[] => {
  switch (data.component_type) {
    case ComponentType.UserSelect:
      return data.values.map((id) => resolved.user(id))
    case ComponentType.RoleSelect:
      return data.values.map((id) => resolved.role(id))
    case ComponentType.MentionableSelect:
      return data.values.map((id) => resolved.mentionable(id))
    case ComponentType.ChannelSelect:
      return data.values.map((id) => resolved.channel(id))
    default:
      return data.values
  }
}

/**
 * Handles a button, a select menu, an item of an overflow menu or a modal. Each file of
 * `src/components/` exports one.
 *
 * It only describes what happens on a click. Make the component itself with `button()`,
 * `stringSelect()`, `modal()`…, and give it the `customId()` of the definition.
 * @typeParam Type - Type given to `setType()`
 * @typeParam Id - ID given to `setId()`
 * @typeParam Fields - Fields given to `setFields()`
 * @typeParam InGuild - `true` after `setGuildOnly()`
 * @example
 * // src/components/closeTicket.ts
 * import { GlyriaComponent } from "@glyria/bot"
 *
 * export default new GlyriaComponent()
 *   .setId("ticket/:id/close")
 *   .setType("button")
 *   .execute(async (ctx) => {
 *     await ctx.update({ content: `Ticket ${ctx.params.id} closed`, components: [] })
 *   })
 * @example
 * // Anywhere else
 * import { actionRow, button } from "@glyria/bot"
 * import closeTicket from "../components/closeTicket.js"
 *
 * await ctx.reply({
 *   content: "Your ticket is open",
 *   components: [actionRow(button({ customId: closeTicket.customId({ id: "42" }), label: "Close" }))],
 * })
 * @example
 * // A modal, opened by any button that has its custom ID
 * import { fileUpload, GlyriaComponent, label, textInput } from "@glyria/bot"
 *
 * export default new GlyriaComponent()
 *   .setId("feedback")
 *   .setType("modal")
 *   .setTitle("Feedback")
 *   .setFields([
 *     label({ label: "Message" }, textInput({ customId: "message", style: "paragraph" })),
 *     label({ label: "Screenshots" }, fileUpload({ customId: "screenshots" })),
 *   ])
 *   .execute(async (ctx) => {
 *     const { message, screenshots } = ctx.fields
 *     await ctx.success(`Thank you! ${screenshots.length} files received.`)
 *   })
 */
export class GlyriaComponent<
  Type extends GlyriaComponentType = "button",
  Id extends string = never,
  Fields extends ModalFields = Record<never, never>,
  InGuild extends boolean = false,
> extends Guarded {
  readonly kind = "component"
  #type: GlyriaComponentType = "button"
  #pattern: IdPattern | undefined
  #title: string | undefined
  #content: readonly ModalContent[] = []
  #handler: RouteHandler | undefined
  #confirmHandler: RouteHandler | undefined

  /** Type and ID, unique in a bot. Used in errors. */
  get name(): string {
    return `${this.#type} ${this.id}`
  }

  /** ID given to `setId()`. */
  get id(): string {
    return this.#pattern?.id ?? ""
  }

  /** Type given to `setType()`. */
  get type(): GlyriaComponentType {
    return this.#type
  }

  /**
   * Sets the ID, made of parts separated by `/`. A part that starts with `:` is a parameter, found
   * in `ctx.params`.
   * @param id - 100 characters at most, with the values of its parameters
   * @throws When the ID cannot be used
   * @example
   * component.setId("ticket/:id/close") // ctx.params.id
   */
  setId<const NewId extends string>(id: NewId): GlyriaComponent<Type, NewId, Fields, InGuild> {
    this.#pattern = new IdPattern(id)
    return this as unknown as GlyriaComponent<Type, NewId, Fields, InGuild>
  }

  /**
   * Sets the type, named after the function that makes the component: `button` for `button()`,
   * `userSelect` for `userSelect()`, `menuItem` for `menuItem()`, `modal` for `modal()`…
   *
   * A select menu gives `ctx.values`, and a modal `ctx.fields`.
   * @param type - Defaults to `button`
   */
  setType<const NewType extends GlyriaComponentType>(
    type: NewType,
  ): GlyriaComponent<NewType, Id, Fields, InGuild> {
    if (type !== "modal" && !Object.hasOwn(messageComponentTypes, type)) {
      const known = [...Object.keys(messageComponentTypes), "modal"].join(", ")
      throw new TypeError(`"${type}" is not a type of component. Use one of: ${known}.`)
    }
    this.#type = type
    return this as unknown as GlyriaComponent<NewType, Id, Fields, InGuild>
  }

  /**
   * Sets the title of a modal.
   * @param title - 45 characters at most
   */
  setTitle(title: string): this {
    this.#title = title
    return this
  }

  /**
   * Sets the fields of a modal. `ctx.fields` has their values, by `customId`.
   *
   * With `setTitle()`, a `button()` or a `menuItem()` that has the `customId()` of this component
   * opens the modal by itself. From a command, use `ctx.showModal(component.modal())`.
   * @param fields - From 1 to 5 labels, each around a field, and text displays
   * @example
   * component.setFields([
   *   label({ label: "Name" }, textInput({ customId: "name" })),
   *   label({ label: "Email" }, textInput({ customId: "email", required: false })),
   * ])
   * // ctx.fields: { name: string, email: string | undefined }
   */
  setFields<const Content extends readonly ModalContent[]>(
    fields: Content,
  ): GlyriaComponent<Type, Id, FieldsOfAll<Content[number]>, InGuild> {
    this.#content = fields
    return this as unknown as GlyriaComponent<Type, Id, FieldsOfAll<Content[number]>, InGuild>
  }

  /** Refuses direct messages, so that `ctx.guild` and `ctx.member` always exist. */
  setGuildOnly(): GlyriaComponent<Type, Id, Fields, true> {
    this.guards.guildOnly = true
    return this as unknown as GlyriaComponent<Type, Id, Fields, true>
  }

  /**
   * Sets the function called when someone uses the component. A handler that sends nothing is fine:
   * Glyria tells Discord that it worked.
   * @param handler - Receives a {@link ButtonContext}, a {@link SelectContext} or a
   * {@link ModalContext}
   */
  execute(handler: (ctx: ComponentContextOf<Type, Id, Fields, InGuild>) => unknown): this {
    this.#handler = handler as RouteHandler
    return this
  }

  /**
   * Sets the function called when the user accepts `ctx.confirm()`, even after a restart.
   * @param handler - Receives a {@link ConfirmContext} that still has the `params`, `values` and
   * `fields`
   */
  onConfirm(
    handler: (ctx: ConfirmContext<ComponentInput<Type, Id, Fields>, InGuild>) => unknown,
  ): this {
    this.#confirmHandler = handler as RouteHandler
    return this
  }

  /**
   * Creates the custom ID to give to a component, such as `button()` or `modal()`.
   * @param params - Value of each parameter of the ID
   * @throws When a value is missing, or when the result has more than 100 characters
   * @example
   * button({ customId: closeTicket.customId({ id: "42" }), label: "Close" })
   */
  customId(
    ...params: keyof ComponentParams<Id> extends never ? [] : [params: ComponentParams<Id>]
  ): string {
    return this.#requirePattern().create(params[0] ?? {})
  }

  /**
   * Creates the modal, to open it from a command.
   * @param params - Value of each parameter of the ID
   * @throws When the title or the fields are missing, or a value of the ID
   * @example
   * await ctx.showModal(feedback.modal())
   */
  modal(
    ...params: keyof ComponentParams<Id> extends never ? [] : [params: ComponentParams<Id>]
  ): MessageBuilder<APIModalInteractionResponseCallbackData> {
    return this.#createModal(this.#requirePattern().create(params[0] ?? {}))
  }

  #createModal(customId: string): MessageBuilder<APIModalInteractionResponseCallbackData> {
    if (this.#title === undefined || this.#content.length === 0) {
      const missing =
        this.#title === undefined ? "title. Add .setTitle()" : "fields. Add .setFields()"
      throw new TypeError(`The ${this.name} cannot be shown: it has no ${missing} to it.`)
    }
    return modal({ customId, title: this.#title }, ...this.#content)
  }

  /** @internal */
  toRoute(): ComponentRoute {
    const pattern = this.#requirePattern()
    const type = this.#type
    const { name } = this
    const fields = this.#readDefinitions(pattern)
    if (type !== "modal" && (this.#title !== undefined || this.#content.length > 0)) {
      const method = this.#title === undefined ? "setFields" : "setTitle"
      throw new TypeError(
        `The ${name} has ${method}(), which is for modals. Add .setType("modal").`,
      )
    }
    return {
      name,
      type,
      pattern,
      ...(this.#title !== undefined &&
        this.#content.length > 0 && { opener: this.#toOpener(name) }),
      scopes: [{ name, guards: this.guards }],
      read: (client, interaction) => this.#read(name, pattern, fields, client, interaction),
      createContext: (init, input) => {
        if (type === "modal") return new ModalContext(init, input)
        if (type === "button" || type === "menuItem") return new ButtonContext(init, input)
        return new SelectContext(init, input)
      },
      execute: requireHandler(`The ${name}`, this.#handler),
      onConfirm: this.#confirmHandler,
    }
  }

  /** Checks the modal at startup, long before someone opens it. */
  #readDefinitions(pattern: IdPattern): ModalFields {
    if (this.#content.length === 0) return {}
    // Without a title, the modal is opened with `ctx.showModal(modal(...))`.
    const options = { customId: pattern.example, title: this.#title ?? "Modal" }
    return definitionsOf(modal(options, ...this.#content).toJSON())
  }

  #toOpener(name: string): Route {
    // The cooldown starts when the form is sent: opening it must not make the user wait.
    const guards = { ...this.guards }
    delete guards.cooldown
    return {
      name: `button that opens the ${name}`,
      scopes: [{ name, guards }],
      read: (_client, { data }) => {
        const { custom_id: customId } = data as APIMessageComponentInteractionData
        return { params: { customId } }
      },
      createContext: (init, input) => new ButtonContext(init, input),
      execute: (ctx: ButtonContext<{ customId: string }>) =>
        ctx.showModal(this.#createModal(ctx.params.customId)),
      onConfirm: undefined,
    }
  }

  #read(
    name: string,
    pattern: IdPattern,
    fields: ModalFields,
    client: GlyriaClient,
    interaction: InteractionInput,
  ): object {
    const data = interaction.data as (APIMessageComponentInteractionData | APIModalSubmission) & {
      resolved?: ResolvedData
    }
    const params = pattern.parse(data.custom_id)
    const resolved = new ResolvedObjects(client, interaction.guild_id, data.resolved)
    if ("components" in data) return { params, fields: readFields(name, data, fields, resolved) }
    return "values" in data ? { params, values: readValues(data, resolved) } : { params }
  }

  #requirePattern(): IdPattern {
    if (this.#pattern) return this.#pattern
    throw new TypeError('A component has no ID. Add .setId("ticket/:id/close") to it.')
  }
}
