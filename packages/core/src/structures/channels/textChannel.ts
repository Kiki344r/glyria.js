import { ChannelType } from "discord-api-types/v10"
import { MessageManager } from "../../managers/messageManager.js"
import type { StartThreadOptions } from "../../managers/messageManager.js"
import type { MessageOptions } from "../../messages/messageOptions.js"
import type { Message } from "../message.js"
import type { TextChannelData } from "./channelData.js"
import { GuildChannel } from "./guildChannel.js"
import type { ThreadChannel } from "./threadChannel.js"

/** A thread that does not start from a message. */
export interface CreateThreadOptions extends StartThreadOptions {
  /** Whether only invited members and moderators see the thread. Defaults to `false`. */
  private?: boolean
  /** Whether members can add other members to a private thread. Defaults to `true`. */
  invitable?: boolean
}

/** Text or announcement channel. */
export class TextChannel extends GuildChannel<TextChannelData> {
  /** Messages of the channel. */
  get messages(): MessageManager {
    return new MessageManager(this.client, this.id, this.guildId)
  }

  /** Text shown at the top of the channel. */
  get topic(): string | undefined {
    return this.raw.topic ?? undefined
  }

  /** Seconds a member waits between two messages. `0` when they do not wait. */
  get slowmodeSeconds(): number {
    return this.raw.rate_limit_per_user ?? 0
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

  /**
   * Creates a thread without a message. Use {@link Message.startThread} to start from one.
   * @param options - Name of the thread, or a full set of options
   * @param reason - Shown in the audit log
   */
  createThread(options: string | CreateThreadOptions, reason?: string): Promise<ThreadChannel> {
    const settings = typeof options === "string" ? { name: options } : options
    const publicType =
      this.type === ChannelType.GuildAnnouncement
        ? ChannelType.AnnouncementThread
        : ChannelType.PublicThread
    return this.client.channels.createThread(
      this.id,
      {
        name: settings.name,
        auto_archive_duration: settings.autoArchiveMinutes,
        rate_limit_per_user: settings.slowmodeSeconds,
        type: settings.private ? ChannelType.PrivateThread : publicType,
        invitable: settings.private ? settings.invitable : undefined,
      },
      reason,
    )
  }
}
