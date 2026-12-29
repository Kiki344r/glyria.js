import type { InteractionMessageOptions } from "@glyria/core"
import type { APIEmbed } from "discord-api-types/v10"
import { embed } from "../../messages/embed/embed.js"

/** What a styled reply accepts besides its text. */
export type StyledReplyOptions = Pick<
  InteractionMessageOptions,
  "ephemeral" | "components" | "files" | "allowedMentions" | "silent"
>

/** The text on a colored card. */
export const toStyle = (text: string, color: number): APIEmbed =>
  embed({ description: text, color }).toJSON()
