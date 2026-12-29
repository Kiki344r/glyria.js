import type { Snowflake } from "discord-api-types/v10"
import { Emoji } from "../../structures/emoji.js"
import { Member } from "../../structures/member.js"
import type { MessageData } from "../../structures/message.js"
import { Message } from "../../structures/message.js"
import type { ChannelEventBase, EventBase, EventDefinitions } from "../dispatchTypes.js"

/** An event about a message known by its ID. */
export interface MessageIdPayload extends ChannelEventBase {
  readonly messageId: Snowflake
}

/** The reaction of a user. */
export interface ReactionPayload extends MessageIdPayload {
  readonly userId: Snowflake
  readonly emoji: Emoji
  /** Whether this is a super reaction. */
  readonly burst: boolean
}

/** The vote of a user in a poll. */
export interface PollVotePayload extends MessageIdPayload {
  readonly userId: Snowflake
  readonly answerId: number
}

/** Events about messages, reactions and polls. */
export interface MessageEvents {
  /**
   * A message was sent, also by the bot itself. Its text is empty without the `MessageContent`
   * intent: see {@link Message}.
   * @example
   * client.on("messageCreate", async ({ message }) => {
   *   if (message.author.bot) return
   *   if (message.content === "!ping") await message.reply("Pong!")
   * })
   */
  messageCreate: EventBase & { readonly message: Message }
  /** A message changed: its text, but also its embeds, pins or flags. */
  messageUpdate: EventBase & {
    readonly message: Message
    /** Message before the change, when a cache had it. */
    readonly previous: Message | undefined
  }
  /** A message was deleted. */
  messageDelete: MessageIdPayload & {
    /** Message before it was deleted, when a cache had it. */
    readonly previous: Message | undefined
  }
  /** Several messages were deleted at once. `messageDelete` is not sent for them. */
  messageDeleteBulk: ChannelEventBase & {
    readonly messageIds: readonly Snowflake[]
    /** Messages a cache had. The others are missing. */
    readonly previous: readonly Message[]
  }
  /** A user reacted to a message. */
  messageReactionAdd: ReactionPayload & {
    /** Member who reacted, in a guild. */
    readonly member: Member | undefined
    /** ID of the user who sent the message. */
    readonly messageAuthorId: Snowflake | undefined
  }
  /** A user removed a reaction. */
  messageReactionRemove: ReactionPayload
  /** Every reaction was removed from a message. */
  messageReactionRemoveAll: MessageIdPayload
  /** Every reaction with one emoji was removed from a message. */
  messageReactionRemoveEmoji: MessageIdPayload & { readonly emoji: Emoji }
  /** A user voted. Sent once per answer. */
  messagePollVoteAdd: PollVotePayload
  /** A user removed a vote. Sent once per answer. */
  messagePollVoteRemove: PollVotePayload
  /** A user started typing. */
  typingStart: ChannelEventBase & {
    readonly userId: Snowflake
    /** Member who is typing, in a guild. */
    readonly member: Member | undefined
    readonly startedAt: Date
  }
}

const messageIntents = ["GuildMessages", "DirectMessages"] as const
const reactionIntents = ["GuildMessageReactions", "DirectMessageReactions"] as const
const pollIntents = ["GuildMessagePolls", "DirectMessagePolls"] as const

interface MessageIds {
  channel_id: Snowflake
  guild_id?: Snowflake
  message_id: Snowflake
}

const buildIds = (data: MessageIds) => ({
  channelId: data.channel_id,
  guildId: data.guild_id,
  messageId: data.message_id,
})

const buildVote = (data: MessageIds & { user_id: Snowflake; answer_id: number }) => ({
  ...buildIds(data),
  userId: data.user_id,
  answerId: data.answer_id,
})

export const messageEvents: EventDefinitions<
  | "MESSAGE_CREATE"
  | "MESSAGE_UPDATE"
  | "MESSAGE_DELETE"
  | "MESSAGE_DELETE_BULK"
  | "MESSAGE_REACTION_ADD"
  | "MESSAGE_REACTION_REMOVE"
  | "MESSAGE_REACTION_REMOVE_ALL"
  | "MESSAGE_REACTION_REMOVE_EMOJI"
  | "MESSAGE_POLL_VOTE_ADD"
  | "MESSAGE_POLL_VOTE_REMOVE"
  | "TYPING_START"
> = {
  MESSAGE_CREATE: {
    intents: messageIntents,
    build: (data, { client }) => ({ message: new Message(client, data as MessageData) }),
  },
  MESSAGE_UPDATE: {
    intents: messageIntents,
    build: (data, { client, previous }) => ({
      message: new Message(client, data as MessageData),
      previous: previous && new Message(client, previous),
    }),
  },
  MESSAGE_DELETE: {
    intents: messageIntents,
    build: (data, { client, previous }) => ({
      ...buildIds({ ...data, message_id: data.id }),
      previous: previous && new Message(client, previous),
    }),
  },
  MESSAGE_DELETE_BULK: {
    intents: ["GuildMessages"],
    build: (data, { client, previous = [] }) => ({
      channelId: data.channel_id,
      guildId: data.guild_id,
      messageIds: data.ids,
      previous: previous.map((message) => new Message(client, message)),
    }),
  },
  MESSAGE_REACTION_ADD: {
    intents: reactionIntents,
    build: (data, { client }) => ({
      ...buildIds(data),
      userId: data.user_id,
      emoji: new Emoji(data.emoji),
      burst: data.burst,
      member:
        data.member && data.guild_id !== undefined
          ? new Member(client, data.guild_id, data.member)
          : undefined,
      messageAuthorId: data.message_author_id,
    }),
  },
  MESSAGE_REACTION_REMOVE: {
    intents: reactionIntents,
    build: (data) => ({
      ...buildIds(data),
      userId: data.user_id,
      emoji: new Emoji(data.emoji),
      burst: data.burst,
    }),
  },
  MESSAGE_REACTION_REMOVE_ALL: { intents: reactionIntents, build: (data) => buildIds(data) },
  MESSAGE_REACTION_REMOVE_EMOJI: {
    intents: reactionIntents,
    build: (data) => ({ ...buildIds(data), emoji: new Emoji(data.emoji) }),
  },
  MESSAGE_POLL_VOTE_ADD: { intents: pollIntents, build: buildVote },
  MESSAGE_POLL_VOTE_REMOVE: { intents: pollIntents, build: buildVote },
  TYPING_START: {
    intents: ["GuildMessageTyping", "DirectMessageTyping"],
    build: (data, { client }) => ({
      channelId: data.channel_id,
      guildId: data.guild_id,
      userId: data.user_id,
      member:
        data.member && data.guild_id !== undefined
          ? new Member(client, data.guild_id, data.member)
          : undefined,
      startedAt: new Date(data.timestamp * 1000),
    }),
  },
}
