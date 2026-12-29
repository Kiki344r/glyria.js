import type { APIGuildForumTag, Snowflake } from "discord-api-types/v10"
import type { StartThreadOptions } from "../../managers/messageManager.js"
import { toMessageRequest } from "../../messages/messageBody.js"
import type { MessageOptions } from "../../messages/messageOptions.js"
import type { ForumChannelData } from "./channelData.js"
import { GuildChannel } from "./guildChannel.js"
import type { ThreadChannel } from "./threadChannel.js"

/** A post in a forum. */
export interface CreatePostOptions extends StartThreadOptions {
  /** First message of the post: a text, or a full set of options. */
  message: string | Omit<MessageOptions, "replyTo" | "poll" | "tts">
  /** IDs of the tags, up to 5. See {@link ForumChannel.tags}. */
  tagIds?: readonly Snowflake[]
}

/** Forum or media channel. It only contains threads, called posts. */
export class ForumChannel extends GuildChannel<ForumChannelData> {
  /** Rules shown to the members who write a post. */
  get topic(): string | undefined {
    return this.raw.topic ?? undefined
  }

  /** Tags that can be given to a post. */
  get tags(): readonly APIGuildForumTag[] {
    return this.raw.available_tags
  }

  /**
   * Creates a post.
   * @param reason - Shown in the audit log
   * @example
   * await forum.createPost({ name: "Patch notes", message: "Here is what changed" })
   */
  async createPost(options: CreatePostOptions, reason?: string): Promise<ThreadChannel> {
    const { body, ...files } = await toMessageRequest(options.message)
    return this.client.channels.createThread(
      this.id,
      {
        name: options.name,
        auto_archive_duration: options.autoArchiveMinutes,
        rate_limit_per_user: options.slowmodeSeconds,
        applied_tags: options.tagIds,
        message: body,
      },
      reason,
      files.files,
    )
  }
}
