import type { GlyriaClient } from "./client.js"
import type { ReplyOptions } from "./commands.js"

/** Discord ID, kept as a string because it does not fit in a number. */
export type Snowflake = string

/** Kind of a {@link Channel}. */
export enum ChannelType {
  /** Text channel in a guild. */
  GuildText = 0,
  /** Direct message. */
  DM = 1,
  /** Voice channel in a guild. */
  GuildVoice = 2,
}

/** Object that comes from Discord. */
export declare abstract class Structure {
  /** Client that created the object. */
  readonly client: GlyriaClient
  /** Discord ID. */
  readonly id: Snowflake
  /** When the object was created, read from its ID. */
  get createdAt(): Date
}

/** Discord user. */
export declare class User extends Structure {
  /** Unique name. */
  readonly username: string
  /** Whether the user is a bot. */
  readonly bot: boolean
  /**
   * Sends a direct message.
   * @param content - Text, or a full set of options
   */
  send(content: string | ReplyOptions): Promise<Message>
}

/** User inside a guild. */
export declare class Member extends Structure {
  /** The user behind the member. */
  readonly user: User
  /** Name used in this guild. */
  nickname: string | null
  /**
   * Bans the member.
   * @param reason - Shown in the audit log
   */
  ban(reason?: string): Promise<void>
}

/** Discord server. */
export declare class Guild extends Structure {
  /** Name of the guild. */
  readonly name: string
  /** ID of the owner. */
  readonly ownerId: Snowflake
  /** Makes the bot leave the guild. */
  leave(): Promise<void>
}

/** Place where messages are sent. */
export declare class Channel extends Structure {
  /** Kind of channel. */
  readonly type: ChannelType
  /**
   * Sends a message.
   * @param content - Text, or a full set of options
   */
  send(content: string | ReplyOptions): Promise<Message>
}

/** Message sent in a channel. */
export declare class Message extends Structure {
  /** Text of the message. */
  readonly content: string
  /** User who sent the message. */
  readonly author: User
  /** ID of the channel. */
  readonly channelId: Snowflake
  /**
   * Edits the message.
   * @param content - New text, or a full set of options
   */
  edit(content: string | ReplyOptions): Promise<Message>
  /** Deletes the message. */
  delete(): Promise<void>
}
