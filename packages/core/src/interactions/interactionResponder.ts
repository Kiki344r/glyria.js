import type {
  APICommandAutocompleteInteractionResponseCallbackData,
  APIInteraction,
  APIInteractionResponse,
  APIMessage,
  APIModalInteractionResponseCallbackData,
  RESTPostAPIInteractionCallbackWithResponseResult,
  Snowflake,
} from "discord-api-types/v10"
import { InteractionResponseType, MessageFlags } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import { toEditMessageRequest, toMessageRequest } from "../messages/messageBody.js"
import type { EditMessageOptions, Encodable, MessageOptions } from "../messages/messageOptions.js"
import { path } from "../rest/path.js"
import type { RestFile } from "../rest/rest.js"
import type { Message } from "../structures/message.js"
import { createMessage } from "../structures/message.js"
import { WebhookRef } from "../structures/webhookRef.js"

/** A response to an interaction. */
export interface InteractionMessageOptions extends Omit<MessageOptions, "replyTo" | "stickers"> {
  /** Whether only the user of the interaction sees the message. Defaults to `false`. */
  ephemeral?: boolean
}

/** What is needed to respond. Can be kept in a {@link Store} to respond from another process. */
export type InteractionKey = Pick<APIInteraction, "id" | "application_id" | "token" | "guild_id">

/** A choice suggested while the user types. */
export type AutocompleteChoice = NonNullable<
  APICommandAutocompleteInteractionResponseCallbackData["choices"]
>[number]

/**
 * Responds to an interaction. The first response must be sent within 3 seconds, once: use
 * `reply()`, `defer()`, `update()`, `deferUpdate()`, `showModal()`, `autocomplete()` or
 * `launchActivity()`. The other methods work for the next 15 minutes.
 * @example
 * client.on("interactionCreate", async ({ interaction }) => {
 *   const responder = new InteractionResponder(client, interaction)
 *   await responder.defer()
 *   await responder.editReply("Done!")
 * })
 */
export class InteractionResponder {
  readonly #client: GlyriaClient
  // Private, because whoever has the token of an interaction can respond to it.
  readonly #key: InteractionKey

  /**
   * @param client - Client that sends the responses
   * @param interaction - Interaction sent by Discord
   */
  constructor(client: GlyriaClient, interaction: InteractionKey) {
    this.#client = client
    this.#key = interaction
  }

  /**
   * First response: sends a message.
   * @param message - Text, or a full set of options
   * @example
   * await responder.reply({ content: "Only you can see this", ephemeral: true })
   */
  async reply(message: string | InteractionMessageOptions): Promise<Message> {
    const { body: data, files } = await toResponse(message)
    // The body of a new message has fields a response does not have, but none is set here.
    const response = { type: InteractionResponseType.ChannelMessageWithSource, data }
    return this.#message(await this.#respond(response as APIInteractionResponse, files, true))
  }

  /**
   * First response: shows that the bot is thinking. Then send the message with `editReply()`.
   * @param options - `ephemeral` decides who sees the message, and cannot change later
   */
  async defer({ ephemeral = false }: { ephemeral?: boolean } = {}): Promise<void> {
    await this.#respond({
      type: InteractionResponseType.DeferredChannelMessageWithSource,
      data: ephemeral ? { flags: MessageFlags.Ephemeral } : {},
    })
  }

  /**
   * First response to a component: edits its message.
   * @param changes - New text, or the options to change
   */
  async update(changes: string | EditMessageOptions): Promise<Message> {
    const { body, files } = await toEditMessageRequest(changes)
    const response = { type: InteractionResponseType.UpdateMessage, data: body }
    return this.#message(await this.#respond(response as APIInteractionResponse, files, true))
  }

  /** First response to a component: shows nothing. Its message can be edited later. */
  async deferUpdate(): Promise<void> {
    await this.#respond({ type: InteractionResponseType.DeferredMessageUpdate })
  }

  /** First response to a command or a component: opens a form. */
  async showModal(modal: Encodable<APIModalInteractionResponseCallbackData>): Promise<void> {
    const data = "toJSON" in modal ? modal.toJSON() : modal
    await this.#respond({ type: InteractionResponseType.Modal, data })
  }

  /**
   * Response to an autocomplete interaction.
   * @param choices - 25 at most. An empty list shows that nothing matches
   */
  async autocomplete(choices: readonly AutocompleteChoice[]): Promise<void> {
    await this.#respond({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices: [...choices] },
    })
  }

  /** First response: opens the activity of the application. */
  async launchActivity(): Promise<void> {
    await this.#respond({ type: InteractionResponseType.LaunchActivity })
  }

  /** Asks Discord for the first response, or for the message of the component. */
  fetchReply(): Promise<Message> {
    return this.#webhook.fetchMessage("@original")
  }

  /**
   * Edits the first response, or sends the message after `defer()`.
   * @param changes - New text, or the options to change
   */
  editReply(changes: string | EditMessageOptions): Promise<Message> {
    return this.#webhook.editMessage("@original", changes)
  }

  /** Deletes the first response. */
  deleteReply(): Promise<void> {
    return this.#webhook.deleteMessage("@original")
  }

  /**
   * Sends another message, after the first response.
   * @param message - Text, or a full set of options
   */
  async followUp(message: string | InteractionMessageOptions): Promise<Message> {
    const { application_id: applicationId, token } = this.#key
    const data = await this.#client.api.request<APIMessage>({
      method: "POST",
      path: path`/webhooks/${applicationId}/${token}`,
      ...(await toResponse(message)),
    })
    return createMessage(this.#client, data, this.#guildId)
  }

  /**
   * Edits a message sent by `followUp()`.
   * @param changes - New text, or the options to change
   */
  editFollowUp(id: Snowflake, changes: string | EditMessageOptions): Promise<Message> {
    return this.#webhook.editMessage(id, changes)
  }

  /** Deletes a message sent by `followUp()`. */
  deleteFollowUp(id: Snowflake): Promise<void> {
    return this.#webhook.deleteMessage(id)
  }

  get #guildId(): Snowflake | undefined {
    return this.#key.guild_id
  }

  get #webhook(): WebhookRef {
    const { application_id: applicationId, token } = this.#key
    return new WebhookRef(this.#client, applicationId, token, this.#guildId)
  }

  #respond(
    response: APIInteractionResponse,
    files?: RestFile[],
    withResponse: boolean = false,
  ): Promise<RESTPostAPIInteractionCallbackWithResponseResult | undefined> {
    return this.#client.api.request({
      method: "POST",
      path: path`/interactions/${this.#key.id}/${this.#key.token}/callback`,
      body: response,
      ...(withResponse && { query: { with_response: true } }),
      ...(files && { files }),
    })
  }

  #message(result: RESTPostAPIInteractionCallbackWithResponseResult | undefined): Message {
    const message = result?.resource?.message
    if (message) return createMessage(this.#client, message, this.#guildId)
    throw new Error("Discord accepted the response to the interaction, but did not send it back.")
  }
}

const toResponse = (message: string | InteractionMessageOptions) => {
  const ephemeral = typeof message === "object" && message.ephemeral
  return toMessageRequest(message, ephemeral ? MessageFlags.Ephemeral : 0)
}
