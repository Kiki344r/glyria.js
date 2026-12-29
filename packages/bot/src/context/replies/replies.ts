import type {
  EditMessageOptions,
  Encodable,
  InteractionMessageOptions,
  InteractionResponder,
  Message,
} from "@glyria/core"
import type { APIEmbed, APIModalInteractionResponseCallbackData } from "discord-api-types/v10"

/** Milliseconds before Glyria tells Discord to wait. Discord gives up after 3 seconds. */
export const autoDeferDelay = 2_000

/** Name of the first response in the API. */
const original = "@original"

/** A message that the next one replaces, such as the one of `ctx.loading()`. */
interface Placeholder {
  id: string
  ephemeral: boolean
  /** Whether it is made of layout components, which can never become a normal message. */
  layout: boolean
  /** Whether it only says that the bot is thinking. */
  thinking: boolean
}

/** Message that contains the component being used. */
export interface SourceMessage {
  ephemeral: boolean
  layout: boolean
  /** Whether the next message replaces it, as with the question of `ctx.confirm()`. */
  replaced: boolean
  /** Changes made when it must be acknowledged before the handler replaces it. */
  disabled?: EditMessageOptions
}

/** Everything a message had is removed unless the new one has it too. */
const toReplacement = (message: InteractionMessageOptions): EditMessageOptions => ({
  content: message.content ?? null,
  embeds: message.embeds ?? [],
  components: message.components ?? [],
  files: message.files ?? [],
  ...(message.allowedMentions !== undefined && { allowedMentions: message.allowedMentions }),
  ...(message.suppressEmbeds !== undefined && { suppressEmbeds: message.suppressEmbeds }),
})

/**
 * Chooses the right way to respond to an interaction. Discord accepts one first response, then
 * edits and new messages. Responses are sent one after the other, even when they are not awaited.
 */
export class Replies {
  readonly #responder: InteractionResponder
  readonly #source: SourceMessage | undefined
  /** What `@original` is, once there was a first response. */
  #original: "none" | "reply" | "source" | "other" = "none"
  #placeholder: Placeholder | undefined
  /** Last message sent or updated. */
  #last: string | undefined
  /** Embed of the last message, when it was a styled one. */
  #style: APIEmbed | undefined
  #queue: Promise<unknown> = Promise.resolve()
  #timer: NodeJS.Timeout | undefined

  constructor(responder: InteractionResponder, source: SourceMessage | undefined) {
    this.#responder = responder
    this.#source = source
    if (source?.replaced) this.#placeholder = { ...source, id: original, thinking: false }
  }

  /** Whether the next message replaces another one. */
  get replacesNext(): boolean {
    return this.#placeholder !== undefined
  }

  /** Tells Discord to wait when the handler does not respond in time. */
  deferLater(): void {
    this.#timer = setTimeout(() => {
      // When it fails, so will the response of the handler, which reports it.
      this.#run(() => this.#acknowledge()).catch(() => {})
    }, autoDeferDelay)
  }

  /** Sends a message, instead of the placeholder when there is one. */
  send(message: InteractionMessageOptions, style?: APIEmbed): Promise<Message> {
    return this.#run(async () => {
      const sent = await this.#send(message)
      this.#style = style
      return sent
    })
  }

  /** Sends a message that the next one replaces. */
  sendPlaceholder(message: InteractionMessageOptions, style: APIEmbed): Promise<Message> {
    return this.#run(async () => {
      const ephemeral = message.ephemeral ?? this.#placeholder?.ephemeral ?? false
      const sent = await this.#send(message)
      const id = this.#last ?? original
      this.#placeholder = { id, ephemeral, layout: false, thinking: false }
      this.#style = style
      return sent
    })
  }

  /** Sends a message next to the placeholder, which stays. */
  followUp(message: InteractionMessageOptions): Promise<Message> {
    return this.#run(async () => {
      if (this.#original === "none" || this.#placeholder?.thinking) return this.#send(message)
      const sent = await this.#responder.followUp(message)
      this.#last = sent.id
      this.#style = undefined
      return sent
    })
  }

  /** Shows that the bot is thinking. Does nothing once there was a response. */
  defer(ephemeral: boolean): Promise<void> {
    return this.#run(async () => {
      if (this.#original === "none") await this.#think(ephemeral)
    })
  }

  /** Edits the last message sent. */
  edit(changes: string | EditMessageOptions): Promise<Message> {
    return this.#run(async () => {
      if (this.#last === undefined) {
        throw new Error(
          `There is nothing to edit yet. Call ctx.reply() first${this.#source ? ", or ctx.update() to edit the message of the component" : ""}.`,
        )
      }
      const styled = typeof changes === "string" && this.#style
      const edited = await this.#edit(
        this.#last,
        styled ? { embeds: [{ ...styled, description: changes }] } : changes,
      )
      if (!styled && typeof changes === "object" && changes.embeds) this.#style = undefined
      this.#placeholder = undefined
      return edited
    })
  }

  /** Edits the message of the component. */
  update(changes: string | EditMessageOptions): Promise<Message> {
    return this.#run(async () => {
      if (!this.#source) {
        throw new Error(
          "This modal was not opened from a component, so there is no message to update. Use ctx.reply().",
        )
      }
      if (this.#original !== "none" && this.#original !== "source") {
        throw new Error("Call ctx.update() before the other responses, such as ctx.reply().")
      }
      const updated =
        this.#original === "none"
          ? await this.#responder.update(changes)
          : await this.#responder.editReply(changes)
      this.#original = "source"
      this.#last = original
      this.#placeholder = undefined
      this.#style = undefined
      return updated
    })
  }

  /** Deletes the last message sent, or the message of the component. */
  delete(): Promise<void> {
    return this.#run(async () => {
      if (this.#original === "none" && this.#source) {
        await this.#responder.deferUpdate()
        this.#original = "source"
      }
      const id = this.#last ?? (this.#original === "source" ? original : undefined)
      if (id === undefined)
        throw new Error("There is nothing to delete yet. Call ctx.reply() first.")
      await this.#delete(id)
      this.#last = undefined
      this.#placeholder = undefined
    })
  }

  /** Opens a form, which must be the first response. */
  showModal(modal: Encodable<APIModalInteractionResponseCallbackData>): Promise<void> {
    return this.#run(async () => {
      if (this.#original !== "none") {
        throw new Error(
          `ctx.showModal() must be the first response, within ${autoDeferDelay / 1000} seconds. Call it before ctx.reply(), ctx.defer() and slow work.`,
        )
      }
      await this.#responder.showModal(modal)
      this.#original = "other"
      this.#placeholder = undefined
    })
  }

  /** Opens the activity of the application, which must be the first response. */
  launchActivity(): Promise<void> {
    return this.#run(async () => {
      await this.#responder.launchActivity()
      this.#original = "other"
      this.#placeholder = undefined
    })
  }

  /**
   * Called once the handler is done.
   * @returns Whether the user got a response
   */
  async finish(): Promise<boolean> {
    return this.#run(async () => {
      if (this.#source) {
        await this.#acknowledge()
        return true
      }
      if (this.#original === "none") return false
      if (!this.#placeholder?.thinking) return true
      await this.#delete(this.#placeholder.id)
      return false
    })
  }

  /** Runs after the previous responses. */
  #run<Result>(respond: () => Promise<Result>): Promise<Result> {
    clearTimeout(this.#timer)
    const result = this.#queue.then(respond)
    this.#queue = result.catch(() => {})
    return result
  }

  async #send(message: InteractionMessageOptions): Promise<Message> {
    const placeholder = this.#placeholder
    const replaces =
      placeholder &&
      !placeholder.layout &&
      // Discord cannot change who sees a message, nor add a poll to it.
      (message.ephemeral ?? placeholder.ephemeral) === placeholder.ephemeral &&
      !message.poll
    let sent: Message
    if (!placeholder) {
      if (this.#original === "none") {
        sent = await this.#responder.reply(message)
        this.#original = "reply"
        this.#last = original
        return sent
      }
      sent = await this.#responder.followUp(message)
      this.#last = sent.id
      return sent
    }
    if (replaces) {
      const replacement = toReplacement(message)
      if (this.#original === "none") {
        sent = await this.#responder.update(replacement)
        this.#original = "source"
      } else {
        sent = await this.#edit(placeholder.id, replacement)
      }
      this.#last = placeholder.id
      this.#placeholder = undefined
      return sent
    }
    if (this.#original === "none") {
      await this.#responder.deferUpdate()
      this.#original = "source"
    }
    await this.#delete(placeholder.id)
    this.#placeholder = undefined
    sent = await this.#responder.followUp({ ephemeral: placeholder.ephemeral, ...message })
    this.#last = sent.id
    return sent
  }

  /** First response when the handler has nothing to say yet. */
  async #acknowledge(): Promise<void> {
    if (this.#original !== "none") return
    if (!this.#source) return this.#think(false)
    if (this.#source.disabled) await this.#responder.update(this.#source.disabled)
    else await this.#responder.deferUpdate()
    this.#original = "source"
  }

  async #think(ephemeral: boolean): Promise<void> {
    await this.#responder.defer({ ephemeral })
    this.#original = "reply"
    this.#last = original
    this.#placeholder = { id: original, ephemeral, layout: false, thinking: true }
  }

  #edit(id: string, changes: string | EditMessageOptions): Promise<Message> {
    return id === original
      ? this.#responder.editReply(changes)
      : this.#responder.editFollowUp(id, changes)
  }

  #delete(id: string): Promise<void> {
    return id === original ? this.#responder.deleteReply() : this.#responder.deleteFollowUp(id)
  }
}
