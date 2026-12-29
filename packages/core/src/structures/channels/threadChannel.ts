import type { APIThreadMember, Snowflake } from "discord-api-types/v10"
import type { EditThreadOptions } from "../../managers/channelOptions.js"
import { MessageManager } from "../../managers/messageManager.js"
import type { MessageOptions } from "../../messages/messageOptions.js"
import { path } from "../../rest/path.js"
import type { GuildRef } from "../guildRef.js"
import type { Message } from "../message.js"
import { parseDate } from "../structure.js"
import { Channel } from "./channel.js"
import type { ThreadChannelData } from "./channelData.js"

/** Thread of a text channel, or post of a forum. */
export class ThreadChannel extends Channel<ThreadChannelData> {
  /** ID of the guild. */
  get guildId(): Snowflake {
    return this.raw.guild_id
  }

  /** Guild of the thread, known by its ID. */
  get guild(): GuildRef {
    return this.client.guilds.ref(this.guildId)
  }

  /** Messages of the thread. */
  get messages(): MessageManager {
    return new MessageManager(this.client, this.id, this.guildId)
  }

  get name(): string {
    return this.raw.name
  }

  /** ID of the channel that contains the thread. */
  get parentId(): Snowflake | undefined {
    return this.raw.parent_id
  }

  /** ID of the user who created the thread. */
  get ownerId(): Snowflake | undefined {
    return this.raw.owner_id
  }

  /** Whether the thread is closed. Sending a message opens it again. */
  get archived(): boolean {
    return this.raw.thread_metadata?.archived ?? false
  }

  /** Whether only moderators can open the thread again. */
  get locked(): boolean {
    return this.raw.thread_metadata?.locked ?? false
  }

  /** When the thread was last archived or opened again. */
  get archiveChangedAt(): Date | undefined {
    return parseDate(this.raw.thread_metadata?.archive_timestamp)
  }

  /** Number of members, 50 at most. */
  get memberCount(): number | undefined {
    return this.raw.member_count
  }

  /** IDs of the tags of a post. */
  get tagIds(): readonly Snowflake[] {
    return this.raw.applied_tags ?? []
  }

  /** Link that opens the thread in Discord. */
  get url(): string {
    return `https://discord.com/channels/${this.guildId}/${this.id}`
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
   * Changes the thread.
   * @param reason - Shown in the audit log
   * @example
   * await thread.edit({ archived: true, locked: true }, "Solved")
   */
  async edit(changes: EditThreadOptions, reason?: string): Promise<ThreadChannel> {
    return (await this.client.channels.edit(this.id, changes, reason)) as ThreadChannel
  }

  /** Makes the bot join the thread. */
  join(): Promise<void> {
    return this.#member("PUT", "@me")
  }

  /** Makes the bot leave the thread. */
  leave(): Promise<void> {
    return this.#member("DELETE", "@me")
  }

  /** Adds a member of the guild to the thread. */
  addMember(userId: Snowflake): Promise<void> {
    return this.#member("PUT", userId)
  }

  /** Removes a member from the thread. */
  removeMember(userId: Snowflake): Promise<void> {
    return this.#member("DELETE", userId)
  }

  /**
   * Asks Discord for the IDs of the members of the thread. Needs the `GuildMembers` intent to be
   * enabled in the Developer Portal.
   */
  async fetchMemberIds(): Promise<Snowflake[]> {
    const members = await this.client.api.request<APIThreadMember[]>({
      method: "GET",
      path: path`/channels/${this.id}/thread-members`,
    })
    return members.flatMap((member) => member.user_id ?? [])
  }

  async #member(method: "PUT" | "DELETE", userId: Snowflake): Promise<void> {
    const target =
      userId === "@me"
        ? path`/channels/${this.id}/thread-members/@me`
        : path`/channels/${this.id}/thread-members/${userId}`
    await this.client.api.request({ method, path: target })
  }
}
