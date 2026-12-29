import type {
  APIEmbed,
  APIMessageTopLevelComponent,
  RESTAPIPoll,
  Snowflake,
} from "discord-api-types/v10"
import type { AllowedMentions } from "./allowedMentions.js"
import type { MessageFile } from "./messageFiles.js"

/** Raw data of Discord, or a builder that makes it. */
export type Encodable<Data> = Data | { toJSON(): Data }

/** What every message can contain, whether it is new or edited. */
export interface MessageContentOptions {
  /** Text, 2,000 characters at most. */
  content?: string
  /** Up to 10 embeds. */
  embeds?: readonly Encodable<APIEmbed>[]
  /**
   * Buttons, menus and layouts. With a layout component, such as a container or a text display,
   * the message cannot have `content`, `embeds`, `poll` or `stickers`.
   */
  components?: readonly Encodable<APIMessageTopLevelComponent>[]
  /** Who the message can notify. `false` notifies nobody. By default, only mentioned users. */
  allowedMentions?: AllowedMentions | false
  /** Hides the previews of links, and every other embed. */
  suppressEmbeds?: boolean
}

/** A new message. */
export interface MessageOptions extends MessageContentOptions {
  /** Files to upload. */
  files?: readonly MessageFile[]
  /** A poll, as described by Discord. */
  poll?: RESTAPIPoll
  /** IDs of up to 3 stickers of the server. */
  stickers?: readonly Snowflake[]
  /** ID of the message to reply to. Sent as a normal message if it was deleted. */
  replyTo?: Snowflake
  /** Sends the message without a push or desktop notification. */
  silent?: boolean
  /** Reads the message aloud. */
  tts?: boolean
}

/** Changes to a message. What is omitted does not change. */
export interface EditMessageOptions extends Omit<MessageContentOptions, "content"> {
  /** New text. `null` removes it. */
  content?: string | null
  /** Replaces the files of the message. An empty list removes them all. */
  files?: readonly MessageFile[]
  /** IDs of the attachments to keep when `files` is given. */
  keepAttachments?: readonly Snowflake[]
}
