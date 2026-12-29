/** Settings of an image URL. */
export interface ImageOptions {
  /** Width in pixels. Defaults to the size chosen by Discord. */
  size?: 16 | 32 | 64 | 128 | 256 | 512 | 1024 | 2048 | 4096
  /**
   * Defaults to `webp`, which keeps animations. `gif` only works for animated images, and `jpg`
   * and `png` are never animated.
   */
  format?: "webp" | "avif" | "png" | "jpg" | "gif"
}

const cdn = "https://cdn.discordapp.com"

/**
 * Builds the URL of an image.
 * @param path - Path without its extension, such as `avatars/1/a_2`
 * @param animated - Whether the image is animated. Read from the hash when omitted
 */
export const imageUrl = (
  path: string,
  { size, format = "webp" }: ImageOptions = {},
  animated: boolean = path.slice(path.lastIndexOf("/") + 1).startsWith("a_"),
): string => {
  const query = new URLSearchParams()
  if (size !== undefined) query.set("size", String(size))
  if (animated && (format === "webp" || format === "avif")) query.set("animated", "true")
  return `${cdn}/${path}.${format}${query.size > 0 ? `?${query}` : ""}`
}

/** URL of one of the avatars given to users without an image. */
export const defaultAvatarUrl = (index: number): string => `${cdn}/embed/avatars/${index}.png`
