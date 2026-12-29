import type { APIAttachment, Snowflake } from "discord-api-types/v10"
import { AttachmentFlags } from "discord-api-types/v10"

/** File sent with a message, or given to a command. */
export class Attachment {
  /** @param raw - Data sent by Discord */
  constructor(readonly raw: APIAttachment) {}

  get id(): Snowflake {
    return this.raw.id
  }

  /** Name of the file, with its extension. */
  get name(): string {
    return this.raw.filename
  }

  /** Alternative text. */
  get description(): string | undefined {
    return this.raw.description
  }

  /** MIME type, such as `image/png`. Based on the name of the file: check the content yourself. */
  get contentType(): string | undefined {
    return this.raw.content_type
  }

  /** Size in bytes. */
  get size(): number {
    return this.raw.size
  }

  /** Link to the file. It expires after some time: download the file to keep it. */
  get url(): string {
    return this.raw.url
  }

  /** Width in pixels, for images and videos. */
  get width(): number | undefined {
    return this.raw.width ?? undefined
  }

  /** Height in pixels, for images and videos. */
  get height(): number | undefined {
    return this.raw.height ?? undefined
  }

  /** Whether the file is blurred until it is clicked. */
  get spoiler(): boolean {
    return ((this.raw.flags ?? 0) & AttachmentFlags.IsSpoiler) !== 0
  }
}
