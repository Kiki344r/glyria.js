import type { GlyriaClient } from "@glyria/core"
import type {
  APIMessageComponentInteractionData,
  APIModalSubmission,
  APIMessageSelectMenuInteractionData,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { requireHandler } from "../commands/chatRoute.js"
import { Guarded } from "../context/guards/guards.js"
import type { ResolvedData } from "../context/resolvedObjects.js"
import { ResolvedObjects } from "../context/resolvedObjects.js"
import type { InteractionInput, Route, RouteHandler } from "../context/route.js"
import type { ConfirmContext } from "../context/sessions/confirmContext.js"
import { ButtonContext, ModalContext, SelectContext } from "./componentContexts.js"
import type {
  GlyriaComponentType,
  ModalFields,
  ModalFieldType,
  ModalFieldValue,
  SelectValues,
} from "./componentTypes.js"
import { fieldTypes, messageComponentTypes } from "./componentTypes.js"
import type { ComponentParams } from "./idPattern.js"
import { IdPattern } from "./idPattern.js"
import { readFields } from "./readFields.js"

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
}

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
 * // A modal, with the types of its fields
 * import { GlyriaComponent } from "@glyria/bot"
 *
 * export default new GlyriaComponent()
 *   .setId("feedback")
 *   .setType("modal")
 *   .setFields({ message: "textInput", screenshots: "fileUpload", email: "textInput?" })
 *   .execute(async (ctx) => {
 *     const { message, screenshots, email } = ctx.fields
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
  #fields: ModalFields = {}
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
   * Declares the fields of a modal, to read them in `ctx.fields`.
   * @param fields - By `customId`, the function that makes the field. Add `?` to a text input, a
   * radio group or a color picker that has `required: false`
   * @example
   * component.setFields({ title: "textInput", details: "textInput?", files: "fileUpload" })
   */
  setFields<const NewFields extends ModalFields>(
    fields: NewFields,
  ): GlyriaComponent<Type, Id, NewFields, InGuild> {
    for (const [customId, type] of Object.entries<ModalFieldType>(fields)) {
      const known = Object.keys(fieldTypes)
      if (known.includes(type.replace(/\?$/, ""))) continue
      throw new TypeError(
        `The field "${customId}" cannot be a "${type}". Use one of: ${known.join(", ")}.`,
      )
    }
    this.#fields = fields
    return this as unknown as GlyriaComponent<Type, Id, NewFields, InGuild>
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

  /** @internal */
  toRoute(): ComponentRoute {
    const pattern = this.#requirePattern()
    const type = this.#type
    const { name } = this
    if (type !== "modal" && Object.keys(this.#fields).length > 0) {
      throw new TypeError(
        `The ${name} has setFields(), which is for modals. Add .setType("modal").`,
      )
    }
    return {
      name,
      type,
      pattern,
      scopes: [{ name, guards: this.guards }],
      read: (client, interaction) => this.#read(name, pattern, client, interaction),
      createContext: (init, input) => {
        if (type === "modal") return new ModalContext(init, input)
        if (type === "button" || type === "menuItem") return new ButtonContext(init, input)
        return new SelectContext(init, input)
      },
      execute: requireHandler(`The ${name}`, this.#handler),
      onConfirm: this.#confirmHandler,
    }
  }

  #read(
    name: string,
    pattern: IdPattern,
    client: GlyriaClient,
    interaction: InteractionInput,
  ): object {
    const data = interaction.data as (APIMessageComponentInteractionData | APIModalSubmission) & {
      resolved?: ResolvedData
    }
    const params = pattern.parse(data.custom_id)
    const resolved = new ResolvedObjects(client, interaction.guild_id, data.resolved)
    if ("components" in data)
      return { params, fields: readFields(name, data, this.#fields, resolved) }
    return "values" in data ? { params, values: readValues(data, resolved) } : { params }
  }

  #requirePattern(): IdPattern {
    if (this.#pattern) return this.#pattern
    throw new TypeError('A component has no ID. Add .setId("ticket/:id/close") to it.')
  }
}
