import type { APIEmbed, APIEmbedField } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCount, checkMaxLength, checkText, fail, named } from "../shared/checks.js"
import { toColor } from "../shared/color.js"
import type { ColorInput } from "../shared/color.js"

/** Options of {@link embed}. */
export interface EmbedOptions {
  /** 256 characters at most. */
  title?: string
  /** Markdown, 4,096 characters at most. */
  description?: string
  /** Link of the title. */
  url?: string
  /** Color of the bar on the side, such as `"#5865F2"`. */
  color?: ColorInput
  /** A date, or an ISO 8601 text. */
  timestamp?: Date | string
  /** `url` opens on a click; `iconUrl` can be `attachment://<name>`. */
  author?: { name: string; url?: string; iconUrl?: string }
  footer?: { text: string; iconUrl?: string }
  /** URL of the large image, or `attachment://<name>`. */
  image?: string
  /** URL of the small image in the corner, or `attachment://<name>`. */
  thumbnail?: string
  /** Up to 25. */
  fields?: readonly EmbedField[]
}

export interface EmbedField {
  /** 256 characters at most. */
  name: string
  /** 1,024 characters at most. */
  value: string
  /** Shown beside the other inline fields. */
  inline?: boolean
}

const toTimestamp = (element: string, timestamp: Date | string): string => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) fail(element, "`timestamp` is not a date. Give a `Date`.")
  return date.toISOString()
}

const toField = (element: string, field: EmbedField): APIEmbedField => {
  const name = named(`${element}, field`, field.name)
  checkText(name, "name", field.name?.trim(), 256)
  checkText(name, "value", field.value?.trim(), 1024)
  return compact<APIEmbedField>({ name: field.name, value: field.value, inline: field.inline })
}

const build = (options: EmbedOptions): APIEmbed => {
  const element = named("Embed", options.title)
  const { author, footer, fields = [] } = options
  checkMaxLength(element, "title", options.title?.trim(), 256)
  checkMaxLength(element, "description", options.description?.trim(), 4096)
  if (author) checkText(element, "author.name", author.name?.trim(), 256)
  if (footer) checkText(element, "footer.text", footer.text?.trim(), 2048)
  checkCount(element, "fields", fields.length, 0, 25)
  const data = compact<APIEmbed>({
    title: options.title,
    description: options.description,
    url: options.url,
    color: toColor(element, options.color),
    timestamp:
      options.timestamp === undefined ? undefined : toTimestamp(element, options.timestamp),
    author:
      author &&
      compact<NonNullable<APIEmbed["author"]>>({
        name: author.name,
        url: author.url,
        icon_url: author.iconUrl,
      }),
    footer:
      footer &&
      compact<NonNullable<APIEmbed["footer"]>>({ text: footer.text, icon_url: footer.iconUrl }),
    image: options.image === undefined ? undefined : { url: options.image },
    thumbnail: options.thumbnail === undefined ? undefined : { url: options.thumbnail },
    fields: fields.length > 0 ? fields.map((field) => toField(element, field)) : undefined,
  })
  const texts = [data.title, data.description, footer?.text, author?.name]
  const hasText = fields.length > 0 || texts.some((text) => text?.trim())
  if (!hasText && !data.image && !data.thumbnail && !data.timestamp) {
    fail(element, "it is empty. Set a `title`, a `description`, a field or an image.")
  }
  return data
}

/**
 * A classic embed, for the `embeds` of a message. It cannot be sent with layout components.
 * @example
 * import { embed } from "@glyria/bot"
 *
 * await ctx.reply({
 *   embeds: [
 *     embed({
 *       title: "Server",
 *       color: "#5865F2",
 *       fields: [{ name: "Members", value: "42", inline: true }],
 *       timestamp: new Date(),
 *     }),
 *   ],
 * })
 */
export const embed = (options: EmbedOptions): MessageBuilder<APIEmbed> =>
  builder(() => build(options))
