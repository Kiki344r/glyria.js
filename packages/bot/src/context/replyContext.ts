import type {
  EditMessageOptions,
  Encodable,
  InteractionMessageOptions,
  Message,
  MessageContentOptions,
} from "@glyria/core"
import { InteractionResponder } from "@glyria/core"
import type { APIModalInteractionResponseCallbackData } from "discord-api-types/v10"
import { InteractionContext } from "./interactionContext.js"
import type { SourceMessage } from "./replies/replies.js"
import { Replies } from "./replies/replies.js"
import type { StyledReplyOptions } from "./replies/styledMessage.js"
import { toStyle } from "./replies/styledMessage.js"
import type { ContextInit } from "./route.js"
import type { ConfirmOptions } from "./sessions/confirm.js"
import { createConfirm } from "./sessions/confirm.js"
import type { PaginateOptions } from "./sessions/paginate.js"
import { createPages } from "./sessions/paginate.js"

/**
 * A context that can respond.
 *
 * Every method finds the right call to Discord by itself: the first response, an edit of what
 * `loading()` or `defer()` shows, or a new message. When a handler takes more than 2 seconds,
 * Glyria tells Discord to wait, and the next response still works.
 */
export abstract class ReplyContext<
  InGuild extends boolean = boolean,
> extends InteractionContext<InGuild> {
  readonly #init: ContextInit
  readonly #replies: Replies

  /** @internal */
  constructor(init: ContextInit, source?: SourceMessage) {
    super(init)
    this.#init = init
    this.#replies = new Replies(new InteractionResponder(init.client, init.interaction), source)
  }

  /** @internal */
  get replies(): Replies {
    return this.#replies
  }

  /**
   * Sends a message. After `loading()` or `defer()`, replaces what they show. After another
   * response, sends a new message.
   * @param message - Text, or a full set of options
   * @example
   * await ctx.reply("Hello")
   * await ctx.reply({ content: "Only you can see this", ephemeral: true })
   */
  async reply(message: string | InteractionMessageOptions): Promise<Message> {
    return this.#replies.send(typeof message === "string" ? { content: message } : message)
  }

  /**
   * Same as `reply()`, with the success color of the theme.
   * @param text - Markdown, 4,096 characters at most
   * @example
   * await ctx.success("Saved")
   */
  async success(text: string, options?: StyledReplyOptions): Promise<Message> {
    return this.#sendStyled(text, this.#init.theme.success, options)
  }

  /**
   * Same as `reply()`, with the error color of the theme.
   * @param text - Markdown, 4,096 characters at most
   * @example
   * if (!member) return ctx.error("This user is not in the server.", { ephemeral: true })
   */
  async error(text: string, options?: StyledReplyOptions): Promise<Message> {
    return this.#sendStyled(text, this.#init.theme.error, options)
  }

  /**
   * Same as `reply()`, with the primary color of the theme.
   * @param text - Markdown, 4,096 characters at most
   */
  async info(text: string, options?: StyledReplyOptions): Promise<Message> {
    return this.#sendStyled(text, this.#init.theme.primary, options)
  }

  /**
   * Shows a message that the next `reply()`, `success()`, `error()`, `info()` or `loading()`
   * replaces.
   * @param text - Markdown, 4,096 characters at most
   * @example
   * await ctx.loading("Creating the channels…")
   * await createChannels()
   * await ctx.success("Done")
   */
  async loading(text: string, options?: StyledReplyOptions): Promise<Message> {
    const style = toStyle(text, this.#init.theme.primary)
    return this.#replies.sendPlaceholder({ ...options, embeds: [style] }, style)
  }

  /**
   * Edits the last message sent by this context. A text changes only the text, and keeps the color
   * of a styled reply.
   * @param changes - New text, or the options to change
   * @throws When nothing was sent yet
   */
  async edit(changes: string | EditMessageOptions): Promise<Message> {
    return this.#replies.edit(changes)
  }

  /**
   * Deletes the last message sent by this context. In a component that sent nothing, deletes the
   * message of the component.
   */
  async delete(): Promise<void> {
    return this.#replies.delete()
  }

  /**
   * Sends a new message, without replacing what `loading()` shows.
   * @param message - Text, or a full set of options
   */
  async followUp(message: string | InteractionMessageOptions): Promise<Message> {
    return this.#replies.followUp(typeof message === "string" ? { content: message } : message)
  }

  /**
   * Shows now that the bot is thinking, then replaced by the next response. Glyria does it by
   * itself after 2 seconds: use it to make the thinking message ephemeral.
   * @param options - `ephemeral` decides who sees it. Defaults to `false`
   */
  async defer({ ephemeral = false }: { ephemeral?: boolean } = {}): Promise<void> {
    return this.#replies.defer(ephemeral)
  }

  /**
   * Opens a form. Must be the first response, within 2 seconds. Its submission goes to the
   * component of type `modal` with this `customId`.
   * @param modal - Made with `modal()`
   * @example
   * await ctx.showModal(
   *   modal(
   *     { customId: feedback.customId(), title: "Feedback" },
   *     label({ label: "Message" }, textInput({ customId: "message" })),
   *   ),
   * )
   */
  async showModal(modal: Encodable<APIModalInteractionResponseCallbackData>): Promise<void> {
    return this.#replies.showModal(modal)
  }

  /** Opens the activity of the application. Must be the first response, within 2 seconds. */
  async launchActivity(): Promise<void> {
    return this.#replies.launchActivity()
  }

  /**
   * Asks the user to confirm with two buttons. It resolves once the question is sent, not when it is
   * answered: the answer goes to `onConfirm()` of the same command or component, even if the bot
   * restarts in the meantime. Only the user who was asked can answer, once.
   * @param question - Text, or a full set of options
   * @throws When the command or component has no `onConfirm()`
   * @example
   * export default new GlyriaCommand()
   *   .setName("reset")
   *   .setDescription("Delete all the scores")
   *   .execute(async (ctx) => {
   *     await ctx.confirm("Delete all the scores?")
   *   })
   *   .onConfirm(async (ctx) => {
   *     await ctx.store.delete("scores")
   *     await ctx.success("Scores deleted")
   *   })
   */
  async confirm(
    question: string | InteractionMessageOptions,
    options: ConfirmOptions = {},
  ): Promise<Message> {
    const content = this.#toOptions(question)
    return this.reply(await createConfirm(this, this.#init.route, content, options))
  }

  /**
   * Sends pages with buttons to move between them. They are kept in the store, so they still work
   * after a restart. Only the user of the interaction can use the buttons.
   * @param pages - One text or message per page. Files are not accepted
   * @example
   * await ctx.paginate(["First page", { embeds: [embed({ title: "Second page" })] }])
   */
  async paginate(
    pages: readonly (string | MessageContentOptions)[],
    options: PaginateOptions = {},
  ): Promise<Message> {
    const contents = pages.map((page) => this.#toOptions(page))
    return this.reply(await createPages(this, contents, options))
  }

  #toOptions<Options extends MessageContentOptions>(
    message: string | Options,
  ): Options | MessageContentOptions {
    if (typeof message !== "string") return message
    return { embeds: [toStyle(message, this.#init.theme.primary)] }
  }

  #sendStyled(text: string, color: number, options?: StyledReplyOptions): Promise<Message> {
    const style = toStyle(text, color)
    return this.#replies.send({ ...options, embeds: [style] }, style)
  }
}
