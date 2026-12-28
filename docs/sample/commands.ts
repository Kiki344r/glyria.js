import type { GlyriaClient } from "./client.js"
import type { Guild, Member, Snowflake, User } from "./structures.js"

/** Values a command option can hold. */
export type OptionValue = string | number | boolean | User

/** Option values of a command, inferred from its definition. */
export type CommandOptions<Command> = Command extends GlyriaCommand<infer Options> ? Options : never

/** Handles one use of a command. */
export type CommandHandler<Options> = (ctx: CommandContext<Options>) => Promise<void>

/** Settings of a command option. */
export interface OptionSettings<Required extends boolean = boolean> {
  /** Text shown under the option in Discord. */
  description: string
  /** Whether the user must fill it in. */
  required?: Required
}

/** What a reply can contain. */
export interface ReplyOptions {
  /** Text of the reply. */
  content?: string
  /** Only show the reply to the user who ran the command. */
  ephemeral?: boolean
}

/** Everything a command handler needs. */
export declare class CommandContext<Options = Record<string, OptionValue>> {
  /** Client that received the command. */
  readonly client: GlyriaClient
  /** Options filled in by the user. */
  readonly options: Options
  /** User who ran the command. */
  readonly user: User
  /** Member who ran the command, or `null` in a direct message. */
  readonly member: Member | null
  /** Guild where the command was run, or `null` in a direct message. */
  readonly guildId: Snowflake | null
  /** Shard that received the command. */
  readonly shardId: number
  /**
   * Sends a reply.
   * @param content - Text, or a full set of options
   */
  reply(content: string | ReplyOptions): Promise<void>
  /**
   * Sends a reply styled as a success.
   * @param text - Text of the reply
   */
  success(text: string): Promise<void>
  /**
   * Sends a reply styled as an error.
   * @param text - Text of the reply
   */
  error(text: string): Promise<void>
  /** Reads the guild where the command was run. */
  guild(): Promise<Guild | null>
}

/**
 * Defines a slash command.
 * @typeParam Options - Options added so far
 * @example
 * export default new GlyriaCommand()
 *   .setName("ping")
 *   .setDescription("Check that the bot is alive")
 *   .execute(async (ctx) => {
 *     await ctx.success("Pong!")
 *   })
 */
export declare class GlyriaCommand<Options = {}> {
  /** Name shown in Discord. */
  readonly name: string
  /**
   * Sets the name shown in Discord.
   * @param name - Lowercase, 32 characters at most
   */
  setName(name: string): this
  /**
   * Sets the text shown under the name.
   * @param description - 100 characters at most
   */
  setDescription(description: string): this
  /**
   * Sets the function called when someone runs the command.
   * @param handler - Receives a {@link CommandContext}
   */
  execute(handler: CommandHandler<Options>): this
}
