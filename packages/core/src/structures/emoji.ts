import type { APIPartialEmoji, Snowflake } from "discord-api-types/v10"
import type { ImageOptions } from "./image.js"
import { imageUrl } from "./image.js"

/**
 * An emoji to react with: a Unicode emoji, a custom emoji as written in a message, or an object.
 * @example
 * await message.react("🔥")
 * await message.react("<:party:123456789012345678>")
 */
export type EmojiInput = string | Emoji | { id: Snowflake; name: string }

/** Unicode emoji, or custom emoji of a server or an application. */
export class Emoji {
  /** @param raw - Data sent by Discord */
  constructor(readonly raw: APIPartialEmoji) {}

  /** ID of a custom emoji, `undefined` for a Unicode emoji. */
  get id(): Snowflake | undefined {
    return this.raw.id ?? undefined
  }

  /** The emoji itself for a Unicode emoji, or its name. `undefined` once deleted. */
  get name(): string | undefined {
    return this.raw.name ?? undefined
  }

  get animated(): boolean {
    return this.raw.animated ?? false
  }

  /** URL of the image of a custom emoji. */
  imageUrl(options?: ImageOptions): string | undefined {
    return this.raw.id ? imageUrl(`emojis/${this.raw.id}`, options, this.animated) : undefined
  }

  /** Text that shows the emoji in a message. */
  toString(): string {
    if (!this.raw.id) return this.raw.name ?? ""
    return `<${this.animated ? "a" : ""}:${this.raw.name ?? "_"}:${this.raw.id}>`
  }
}

/** Converts an emoji to what the reaction endpoints expect. */
export const toReactionEmoji = (emoji: EmojiInput): string => {
  if (typeof emoji === "string") return /^<a?:(\w+:\d+)>$/.exec(emoji)?.[1] ?? emoji
  return emoji.id ? `${emoji.name ?? "_"}:${emoji.id}` : (emoji.name ?? "")
}
