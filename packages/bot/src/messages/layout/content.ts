import type {
  APIFileComponent,
  APIMediaGalleryComponent,
  APIMediaGalleryItem,
  APISeparatorComponent,
  APITextDisplayComponent,
  APIThumbnailComponent,
} from "discord-api-types/v10"
import { ComponentType, SeparatorSpacingSize, ThumbnailSize } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCount, checkMaxLength, checkText, fail, named } from "../shared/checks.js"

/** Options of {@link separator}. */
export interface SeparatorOptions {
  /** Whether a line is drawn. Defaults to `true`. */
  divider?: boolean
  /** Space around it. Defaults to `"small"`. */
  spacing?: "small" | "large"
}

/** An image or a video. */
export interface MediaOptions {
  /** A direct link to the file, or `attachment://<name>` for an uploaded one. */
  url: string
  /** Alternative text, 1,024 characters at most. */
  description?: string
  /** Blurs it until it is clicked. */
  spoiler?: boolean
}

/** Options of {@link thumbnail}. */
export interface ThumbnailOptions extends MediaOptions {
  /** Defaults to `"largeResponsive"`. Responsive sizes shrink on narrow screens. */
  size?: "largeResponsive" | "large" | "mediumResponsive" | "medium" | "small"
}

/** Options of {@link file}. */
export interface FileOptions {
  /** `attachment://<name>` of a file sent with the message. */
  url: `attachment://${string}`
  spoiler?: boolean
}

const sizes = {
  largeResponsive: ThumbnailSize.LargeResponsive,
  large: ThumbnailSize.Large,
  mediumResponsive: ThumbnailSize.MediumResponsive,
  medium: ThumbnailSize.Medium,
  small: ThumbnailSize.Small,
} as const

const toMedia = (element: string, options: MediaOptions): APIMediaGalleryItem => {
  if (!options.url) fail(element, "`url` is required.")
  checkMaxLength(element, "description", options.description, 1024)
  return compact<APIMediaGalleryItem>({
    media: { url: options.url },
    description: options.description,
    spoiler: options.spoiler,
  })
}

/**
 * Text in Markdown. All the text displays of a message or modal share 4,000 characters.
 * @example
 * import { textDisplay } from "@glyria/bot"
 *
 * await ctx.reply({ components: [textDisplay("# Hello!")] })
 */
export const textDisplay = (content: string): MessageBuilder<APITextDisplayComponent> =>
  builder(() => {
    checkText(named("Text display", content), "content", content, 4000)
    return { type: ComponentType.TextDisplay, content }
  })

/** Vertical space, with a line by default. */
export const separator = (options: SeparatorOptions = {}): MessageBuilder<APISeparatorComponent> =>
  builder(() =>
    compact<APISeparatorComponent>({
      type: ComponentType.Separator,
      divider: options.divider,
      spacing:
        options.spacing &&
        (options.spacing === "large" ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small),
    }),
  )

/** A small image, used as the accessory of a `section()`. Videos are not supported. */
export const thumbnail = (options: ThumbnailOptions): MessageBuilder<APIThumbnailComponent> =>
  builder(() =>
    compact<APIThumbnailComponent>({
      type: ComponentType.Thumbnail,
      ...toMedia(named("Thumbnail", options.url), options),
      size: options.size && sizes[options.size],
    }),
  )

/**
 * A grid of 1 to 10 images or videos.
 * @example
 * import { mediaGallery } from "@glyria/bot"
 *
 * const gallery = mediaGallery({ url: "https://example.com/cat.png", description: "A cat" })
 */
export const mediaGallery = (
  ...items: readonly MediaOptions[]
): MessageBuilder<APIMediaGalleryComponent> =>
  builder(() => {
    checkCount("Media gallery", "items", items.length, 1, 10)
    return {
      type: ComponentType.MediaGallery,
      items: items.map((item) => toMedia(named("Media gallery item", item.url), item)),
    }
  })

/**
 * Shows a file sent with the message. One file per component.
 * @example
 * import { file } from "@glyria/bot"
 *
 * await ctx.reply({
 *   components: [file({ url: "attachment://report.json" })],
 *   files: [{ name: "report.json", data: "{}" }],
 * })
 */
export const file = (options: FileOptions): MessageBuilder<APIFileComponent> =>
  builder(() => {
    const prefix = "attachment://"
    if (!options.url.startsWith(prefix) || options.url.length === prefix.length) {
      fail(
        named("File", options.url),
        "`url` must be `attachment://<name>`, with the file in `files`.",
      )
    }
    return compact<APIFileComponent>({
      type: ComponentType.File,
      file: { url: options.url },
      spoiler: options.spoiler,
    })
  })
