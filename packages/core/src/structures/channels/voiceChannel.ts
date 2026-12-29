import { MessageManager } from "../../managers/messageManager.js"
import type { MessageOptions } from "../../messages/messageOptions.js"
import { path, withReason } from "../../rest/path.js"
import type { Message } from "../message.js"
import type { VoiceChannelData } from "./channelData.js"
import { GuildChannel } from "./guildChannel.js"

/** Voice or stage channel, with its text chat. */
export class VoiceChannel extends GuildChannel<VoiceChannelData> {
  /** Messages of the text chat. */
  get messages(): MessageManager {
    return new MessageManager(this.client, this.id, this.guildId)
  }

  /** Sound quality, in bits per second. */
  get bitrate(): number | undefined {
    return this.raw.bitrate
  }

  /** Number of users who can join. `0` when there is no limit. */
  get userLimit(): number {
    return this.raw.user_limit ?? 0
  }

  /**
   * Sends a message in the text chat.
   * @param message - Text, or a full set of options
   */
  send(message: string | MessageOptions): Promise<Message> {
    return this.messages.send(message)
  }

  /** Shows that the bot is typing, for 10 seconds or until it sends a message. */
  sendTyping(): Promise<void> {
    return this.messages.sendTyping()
  }

  /**
   * Sets the status shown under the name of a voice channel.
   * @param status - 500 characters at most. `null` removes it
   * @param reason - Shown in the audit log
   */
  async setStatus(status: string | null, reason?: string): Promise<void> {
    await this.client.api.request({
      method: "PUT",
      path: path`/channels/${this.id}/voice-status`,
      body: { status },
      ...withReason(reason),
    })
  }
}
