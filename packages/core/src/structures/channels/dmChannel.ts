import { MessageManager } from "../../managers/messageManager.js"
import type { MessageOptions } from "../../messages/messageOptions.js"
import type { Message } from "../message.js"
import { User } from "../user.js"
import { Channel } from "./channel.js"
import type { DMChannelData } from "./channelData.js"

/** Direct messages with one user, or with a group. */
export class DMChannel extends Channel<DMChannelData> {
  /** Messages of the channel. */
  get messages(): MessageManager {
    return new MessageManager(this.client, this.id)
  }

  /** Users in the channel, without the bot. */
  get recipients(): User[] {
    return (this.raw.recipients ?? []).map((user) => new User(this.client, user))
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
}
