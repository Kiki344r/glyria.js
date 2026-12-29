import type { EditMessageOptions } from "@glyria/core"
import { Message, MessageFlags } from "@glyria/core"
import type { APIMessage } from "discord-api-types/v10"
import { ReplyContext } from "./replyContext.js"
import type { SourceMessage } from "./replies/replies.js"
import type { ContextInit } from "./route.js"

const messageOf = (init: ContextInit): APIMessage | undefined =>
  (init.interaction as { message?: APIMessage }).message

const toSource = (
  message: APIMessage | undefined,
  options: Pick<SourceMessage, "replaced" | "disabled">,
): SourceMessage | undefined => {
  if (!message) return undefined
  const flags = message.flags ?? 0
  return {
    ephemeral: (flags & MessageFlags.Ephemeral) !== 0,
    layout: (flags & MessageFlags.IsComponentsV2) !== 0,
    ...options,
  }
}

/** Context of what happens on a message sent by the bot. */
export abstract class ComponentContext<
  InGuild extends boolean = boolean,
> extends ReplyContext<InGuild> {
  readonly #message: APIMessage | undefined

  /** @internal */
  constructor(
    init: ContextInit,
    options: Pick<SourceMessage, "replaced" | "disabled"> = { replaced: false },
  ) {
    const message = messageOf(init)
    super(init, toSource(message, options))
    this.#message = message
  }

  /** @internal */
  protected get source(): Message | undefined {
    const message = this.#message
    if (!message) return undefined
    const { guildId } = this
    return new Message(
      this.client,
      guildId === undefined ? message : { guild_id: guildId, ...message },
    )
  }

  /**
   * Edits the message of the component. Call it before the other responses.
   * @param changes - New text, or the options to change
   * @example
   * await ctx.update({ content: "Ticket closed", components: [] })
   */
  async update(changes: string | EditMessageOptions): Promise<Message> {
    return this.replies.update(changes)
  }
}

/** Context of a component inside a message. */
export abstract class MessageComponentContext<
  InGuild extends boolean = boolean,
> extends ComponentContext<InGuild> {
  /** Message that contains the component. */
  get message(): Message {
    // Discord always sends it, except for some modals.
    return this.source as Message
  }
}
