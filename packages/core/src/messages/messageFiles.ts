import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import type { RESTAPIAttachment } from "discord-api-types/v10"
import type { RestFile } from "../rest/rest.js"

/** Settings of a file sent with a message. */
export interface MessageFileSettings {
  /** Alternative text, 1,024 characters at most. */
  description?: string
  /** Blurs the file until it is clicked. */
  spoiler?: boolean
  /** MIME type, such as `image/png`. */
  contentType?: string
}

/** A file read from the disk. */
export interface MessageFileFromPath extends MessageFileSettings {
  /** Path of the file. Never use a path written by a user: they could read any file. */
  path: string
  /** Name shown on Discord. Defaults to the name of the file. */
  name?: string
}

/** A file made by the bot. */
export interface MessageFileFromData extends MessageFileSettings {
  /** Name shown on Discord, with its extension. */
  name: string
  /** Content of the file. A string is written as UTF-8 text. */
  data: Uint8Array | Blob | string
}

/**
 * A file to send, 20 MiB at most unless the server is boosted. An embed can show an image with
 * `attachment://<name>`.
 * @example
 * await channel.send({ files: [{ path: "./cat.png", description: "A cat" }] })
 * @example
 * await channel.send({ files: [{ name: "report.json", data: JSON.stringify(report) }] })
 */
export type MessageFile = MessageFileFromPath | MessageFileFromData

const readData = async (file: MessageFile): Promise<Uint8Array> => {
  if ("path" in file) return readFile(file.path)
  if (typeof file.data === "string") return Buffer.from(file.data)
  if (file.data instanceof Blob) return new Uint8Array(await file.data.arrayBuffer())
  if (file.data instanceof Uint8Array) return file.data
  throw new TypeError(
    `The file "${file.name}" has no content: set \`data\` to a Buffer, a Blob or a string, or use \`path\`.`,
  )
}

const nameOf = (file: MessageFile): string =>
  file.name ?? ("path" in file ? basename(file.path) : "file")

/** Reads the files to upload. */
export const toRestFiles = (files: readonly MessageFile[]): Promise<RestFile[]> =>
  Promise.all(
    files.map(async (file) => ({
      name: nameOf(file),
      data: await readData(file),
      ...(file.contentType !== undefined && { contentType: file.contentType }),
    })),
  )

/** Describes the files in the message. IDs match the position of each upload. */
export const toAttachments = (files: readonly MessageFile[]): RESTAPIAttachment[] =>
  files.map((file, id) => ({
    id,
    filename: nameOf(file),
    description: file.description,
    is_spoiler: file.spoiler,
  }))
