import type { EmojiInput } from "@glyria/core"
import type { APIMessageComponentEmoji } from "discord-api-types/v10"
import { compact } from "./builder.js"

/** Converts `"🔥"`, `"<:party:123>"` or an emoji object to what components expect. */
export const toComponentEmoji = (
  emoji: EmojiInput | undefined,
): APIMessageComponentEmoji | undefined => {
  if (emoji === undefined) return undefined
  if (typeof emoji !== "string") {
    const animated = "animated" in emoji && emoji.animated === true
    return compact<APIMessageComponentEmoji>({
      id: emoji.id,
      name: emoji.name,
      animated: animated || undefined,
    })
  }
  const [, animated, name, id] = /^<(a?):(\w+):(\d+)>$/.exec(emoji) ?? []
  if (!id) return { name: emoji }
  return compact<APIMessageComponentEmoji>({ id, name, animated: animated ? true : undefined })
}
