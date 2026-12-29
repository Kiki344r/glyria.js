import type { Snowflake } from "discord-api-types/v10"
import { ChannelFlags, ChannelType } from "discord-api-types/v10"
import type { GlyriaClient } from "../../client/glyriaClient.js"
import { path, withReason } from "../../rest/path.js"
import { Structure } from "../structure.js"
import type { AnyChannel, GuildBasedChannel, SendableChannel } from "./createChannel.js"
import type { DMChannel } from "./dmChannel.js"
import type { ThreadChannel } from "./threadChannel.js"
import type { VoiceChannel } from "./voiceChannel.js"

/** What Discord sends for every channel. */
export interface ChannelData {
  id: Snowflake
  type: ChannelType
  flags?: ChannelFlags
}

/**
 * What every channel has. Compare {@link Channel.type}, or use a method such as
 * {@link Channel.isSendable}, to reach the rest.
 * @example
 * const channel = await client.channels.fetch(id)
 * if (channel.isSendable()) await channel.send("Hello")
 */
export abstract class Channel<Data extends ChannelData = ChannelData> extends Structure {
  /**
   * @param client - Client that received the channel
   * @param raw - Data sent by Discord
   */
  constructor(
    client: GlyriaClient,
    readonly raw: Data,
  ) {
    super(client)
  }

  get id(): Snowflake {
    return this.raw.id
  }

  /** Kind of channel. */
  get type(): Data["type"] {
    return this.raw.type
  }

  /**
   * Whether the bot cannot see the channel. Discord then hides its data: only `id`, `type`,
   * `position` and `parentId` are true. The name is a placeholder.
   */
  get obfuscated(): boolean {
    return ((this.raw.flags ?? 0) & ChannelFlags.ChannelObfuscated) !== 0
  }

  /** Whether messages can be sent in the channel. The bot can still lack the permission. */
  isSendable(): this is SendableChannel {
    return "messages" in this
  }

  /** Whether the channel is in a guild. */
  isGuildBased(): this is GuildBasedChannel {
    return "guild" in this
  }

  /** Whether the channel is a thread, or a post in a forum. */
  isThread(): this is ThreadChannel {
    const { type } = this.raw
    return (
      type === ChannelType.AnnouncementThread ||
      type === ChannelType.PublicThread ||
      type === ChannelType.PrivateThread
    )
  }

  /** Whether the channel is a voice or stage channel. */
  isVoice(): this is VoiceChannel {
    const { type } = this.raw
    return type === ChannelType.GuildVoice || type === ChannelType.GuildStageVoice
  }

  /** Whether the channel is a direct message, alone or in a group. */
  isDM(): this is DMChannel {
    const { type } = this.raw
    return type === ChannelType.DM || type === ChannelType.GroupDM
  }

  /** Asks Discord for the current channel. */
  fetch(): Promise<AnyChannel> {
    return this.client.channels.fetch(this.id)
  }

  /**
   * Deletes the channel, or closes a direct message.
   * @param reason - Shown in the audit log
   */
  async delete(reason?: string): Promise<void> {
    await this.client.api.request({
      method: "DELETE",
      path: path`/channels/${this.id}`,
      ...withReason(reason),
    })
  }

  /** Text that links to the channel in a message. */
  toString(): string {
    return `<#${this.id}>`
  }
}
