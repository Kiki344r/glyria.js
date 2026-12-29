import type { Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../../client/glyriaClient.js"
import { MessageManager } from "../../managers/messageManager.js"
import type { MessageOptions } from "../../messages/messageOptions.js"
import type { Message } from "../message.js"
import { Structure } from "../structure.js"
import type { AnyChannel } from "./createChannel.js"

/**
 * A channel known only by its ID. It can send messages without a request or a cache. Call
 * {@link ChannelRef.fetch} to read its name and settings.
 * @example
 * await client.channels.ref(process.env.LOGS_CHANNEL!).send("The bot is online")
 */
export class ChannelRef extends Structure {
  /** ID of the guild, when it is known. */
  readonly guildId: Snowflake | undefined

  /**
   * @param client - Client that can act on the channel
   * @param id - ID of the channel
   * @param guildId - ID of its guild, given to the messages sent in the channel
   */
  constructor(
    client: GlyriaClient,
    readonly id: Snowflake,
    guildId?: Snowflake,
  ) {
    super(client)
    this.guildId = guildId
  }

  /** Messages of the channel. */
  get messages(): MessageManager {
    return new MessageManager(this.client, this.id, this.guildId)
  }

  /** Asks Discord for the current channel. */
  fetch(): Promise<AnyChannel> {
    return this.client.channels.fetch(this.id)
  }

  /**
   * Sends a message.
   * @param message - Text, or a full set of options
   */
  send(message: string | MessageOptions): Promise<Message> {
    return this.messages.send(message)
  }

  /** Shows that the bot is typing, for 10 seconds or until it sends a message. */
  sendTyping(): Promise<void> {
    return this.messages.sendTyping()
  }

  /** Text that links to the channel in a message. */
  toString(): string {
    return `<#${this.id}>`
  }
}
