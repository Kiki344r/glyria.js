import type {
  APIEmbed,
  APIGuildMember,
  APIMessage,
  APIMessageTopLevelComponent,
  MessageType,
  Snowflake,
} from "discord-api-types/v10"
import { MessageFlags } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"
import type { FetchReactionsOptions, StartThreadOptions } from "../managers/messageManager.js"
import type { EditMessageOptions, MessageOptions } from "../messages/messageOptions.js"
import { Attachment } from "./attachment.js"
import type { ChannelRef } from "./channels/channelRef.js"
import type { ThreadChannel } from "./channels/threadChannel.js"
import type { EmojiInput } from "./emoji.js"
import { Emoji } from "./emoji.js"
import type { GuildRef } from "./guildRef.js"
import { Member } from "./member.js"
import { parseDate, Structure } from "./structure.js"
import { User } from "./user.js"

/** Message as sent by Discord. `guild_id` and `member` only come from the gateway. */
export type MessageData = APIMessage & {
  guild_id?: Snowflake
  member?: Omit<APIGuildMember, "user">
}

/** Reactions to a message with one emoji. */
export interface MessageReaction {
  readonly emoji: Emoji
  /** Number of users who reacted. */
  readonly count: number
  /** Whether the bot reacted. */
  readonly me: boolean
}

/** Where a message comes from: the message it replies to, forwards, pins… */
export interface MessageReference {
  readonly messageId: Snowflake | undefined
  readonly channelId: Snowflake
  readonly guildId: Snowflake | undefined
}

/**
 * Message sent in a channel.
 *
 * Without the `MessageContent` intent, `content` is empty, `attachments`, `embeds` and
 * `components` are empty lists, and `raw.poll` is missing. Discord still sends them for messages
 * of the bot, direct messages, messages that mention the bot, and the target of a message command.
 */
export class Message extends Structure {
  #author: User | undefined
  #member: Member | undefined

  /**
   * @param client - Client that received the message
   * @param raw - Data sent by Discord
   */
  constructor(
    client: GlyriaClient,
    readonly raw: MessageData,
  ) {
    super(client)
  }

  get id(): Snowflake {
    return this.raw.id
  }

  /** ID of the channel. */
  get channelId(): Snowflake {
    return this.raw.channel_id
  }

  /** Channel of the message, known by its ID. */
  get channel(): ChannelRef {
    return this.client.channels.ref(this.channelId, this.guildId)
  }

  /**
   * ID of the guild. `undefined` in a direct message, for an ephemeral message, and when the
   * message was fetched from a channel whose guild was unknown.
   */
  get guildId(): Snowflake | undefined {
    return this.raw.guild_id
  }

  /** Guild of the message, known by its ID. */
  get guild(): GuildRef | undefined {
    return this.guildId === undefined ? undefined : this.client.guilds.ref(this.guildId)
  }

  /** Text of the message. Empty without the `MessageContent` intent, see {@link Message}. */
  get content(): string {
    return this.raw.content
  }

  /** User who sent the message. Made up by Discord when {@link Message.webhookId} is set. */
  get author(): User {
    return (this.#author ??= new User(this.client, this.raw.author))
  }

  /** Author as a member of the guild. Only sent by the gateway, and never for a webhook. */
  get member(): Member | undefined {
    const { member, author } = this.raw
    if (!member || this.guildId === undefined) return undefined
    return (this.#member ??= new Member(this.client, this.guildId, { ...member, user: author }))
  }

  /** Kind of message. Can be a number Glyria does not know yet. */
  get type(): MessageType {
    return this.raw.type
  }

  /** When the text was last edited. */
  get editedAt(): Date | undefined {
    return parseDate(this.raw.edited_timestamp)
  }

  /** Files of the message. Empty without the `MessageContent` intent, see {@link Message}. */
  get attachments(): Attachment[] {
    return this.raw.attachments.map((attachment) => new Attachment(attachment))
  }

  /** Embeds of the message. Empty without the `MessageContent` intent, see {@link Message}. */
  get embeds(): readonly APIEmbed[] {
    return this.raw.embeds
  }

  /** Components of the message. Empty without the `MessageContent` intent, see {@link Message}. */
  get components(): readonly APIMessageTopLevelComponent[] {
    return this.raw.components ?? []
  }

  /** Users mentioned by the message, including the author of the message it replies to. */
  get mentions(): User[] {
    return this.raw.mentions.map((user) => new User(this.client, user))
  }

  /** IDs of the roles mentioned by the message. */
  get mentionedRoleIds(): readonly Snowflake[] {
    return this.raw.mention_roles
  }

  /** Whether the message notified `@everyone` or `@here`. */
  get mentionsEveryone(): boolean {
    return this.raw.mention_everyone
  }

  get reactions(): MessageReaction[] {
    return (this.raw.reactions ?? []).map(({ emoji, count, me }) => ({
      emoji: new Emoji(emoji),
      count,
      me,
    }))
  }

  /** Message this one replies to, forwards or announces. */
  get reference(): MessageReference | undefined {
    const reference = this.raw.message_reference
    if (!reference) return undefined
    return {
      messageId: reference.message_id,
      channelId: reference.channel_id,
      guildId: reference.guild_id,
    }
  }

  /** Message this one replies to. `undefined` when it was deleted or not sent by Discord. */
  get repliedMessage(): Message | undefined {
    const replied = this.raw.referenced_message
    if (!replied) return undefined
    const { guildId } = this
    return new Message(this.client, guildId ? { guild_id: guildId, ...replied } : replied)
  }

  get pinned(): boolean {
    return this.raw.pinned
  }

  /** ID of the webhook that sent the message. */
  get webhookId(): Snowflake | undefined {
    return this.raw.webhook_id
  }

  /** Whether only one user can see the message. */
  get ephemeral(): boolean {
    return ((this.raw.flags ?? 0) & MessageFlags.Ephemeral) !== 0
  }

  /** Link that opens the message in Discord. */
  get url(): string {
    return `https://discord.com/channels/${this.guildId ?? "@me"}/${this.channelId}/${this.id}`
  }

  /** Asks Discord for the current message. */
  fetch(): Promise<Message> {
    return this.channel.messages.fetch(this.id)
  }

  /**
   * Replies to the message.
   * @param message - Text, or a full set of options
   * @example
   * await message.reply("Pong!")
   */
  reply(message: string | MessageOptions): Promise<Message> {
    const options = typeof message === "string" ? { content: message } : message
    return this.channel.send({ replyTo: this.id, ...options })
  }

  /**
   * Edits the message, which must come from the bot.
   * @param changes - New text, or the options to change
   */
  edit(changes: string | EditMessageOptions): Promise<Message> {
    return this.channel.messages.edit(this.id, changes, this.raw.flags)
  }

  /** Deletes the message. */
  delete(): Promise<void> {
    return this.channel.messages.delete(this.id)
  }

  /**
   * Copies the message to another channel.
   * @param channelId - Channel that receives the copy
   */
  forward(channelId: Snowflake): Promise<Message> {
    return this.channel.messages.forward(this.id, channelId)
  }

  /**
   * Adds a reaction of the bot.
   * @example
   * await message.react("👍")
   */
  react(emoji: EmojiInput): Promise<void> {
    return this.channel.messages.react(this.id, emoji)
  }

  /**
   * Removes a reaction.
   * @param userId - Who reacted. Defaults to the bot
   */
  removeReaction(emoji: EmojiInput, userId?: Snowflake): Promise<void> {
    return this.channel.messages.removeReaction(this.id, emoji, userId)
  }

  /**
   * Removes every reaction.
   * @param emoji - Only remove the reactions with this emoji
   */
  clearReactions(emoji?: EmojiInput): Promise<void> {
    return this.channel.messages.clearReactions(this.id, emoji)
  }

  /** Asks Discord for the users who reacted with an emoji, 25 by default. */
  fetchReactions(emoji: EmojiInput, options?: FetchReactionsOptions): Promise<User[]> {
    return this.channel.messages.fetchReactions(this.id, emoji, options)
  }

  /**
   * Pins the message.
   * @param reason - Shown in the audit log
   */
  pin(reason?: string): Promise<void> {
    return this.channel.messages.pin(this.id, reason)
  }

  /**
   * Unpins the message.
   * @param reason - Shown in the audit log
   */
  unpin(reason?: string): Promise<void> {
    return this.channel.messages.unpin(this.id, reason)
  }

  /**
   * Starts a thread from the message. The thread gets the same ID.
   * @param options - Name of the thread, or a full set of options
   * @param reason - Shown in the audit log
   */
  startThread(options: string | StartThreadOptions, reason?: string): Promise<ThreadChannel> {
    return this.channel.messages.startThread(this.id, options, reason)
  }

  /** Sends the message of an announcement channel to the servers that follow it. */
  publish(): Promise<Message> {
    return this.channel.messages.publish(this.id)
  }
}

/**
 * Creates a message received from the API, which leaves its guild out.
 * @internal
 */
export const createMessage = (
  client: GlyriaClient,
  data: APIMessage,
  guildId: Snowflake | undefined,
): Message => new Message(client, guildId === undefined ? data : { guild_id: guildId, ...data })
