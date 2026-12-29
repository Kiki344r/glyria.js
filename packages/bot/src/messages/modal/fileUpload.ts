import type { APIFileUploadComponent, FileUploadType } from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, compact } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import {
  checkCount,
  checkCustomId,
  checkOptionalMinimum,
  checkValueRange,
  fail,
  named,
} from "../shared/checks.js"
import type { ModalFieldBuilder } from "./modalField.js"

/** Options of {@link fileUpload}. */
export interface FileUploadOptions<Id extends string = string> {
  /** 1 to 100 characters, unique in the modal. */
  customId: Id
  /** Fewest files, from 0 to 10. Defaults to 1. */
  minValues?: number
  /** Most files, from 1 to 10. Defaults to 1. */
  maxValues?: number
  /** Defaults to `true`. */
  required?: boolean
  /**
   * `"image"`, `"video"`, `"audio"` or extensions such as `".pdf"`, 10 at most. Discord only looks
   * at the name of the file: check its content yourself.
   */
  fileTypes?: readonly FileUploadType[]
}

/**
 * Lets a user send files through a modal, placed in a `label()`.
 * @example
 * import { fileUpload, label } from "@glyria/bot"
 *
 * const proof = label(
 *   { label: "Screenshot" },
 *   fileUpload({ customId: "proof", fileTypes: ["image"], maxValues: 3 }),
 * )
 */
export const fileUpload = <const Id extends string>(
  options: FileUploadOptions<Id>,
): MessageBuilder<APIFileUploadComponent> &
  ModalFieldBuilder<{ readonly [Name in Id]: "fileUpload" }> =>
  builder(() => {
    const element = named("File upload", options.customId)
    checkCustomId(element, options.customId)
    checkValueRange(element, options, 1, 10)
    checkOptionalMinimum(element, options.minValues, options.required)
    const types = options.fileTypes
    if (types) {
      checkCount(element, "file types", types.length, 0, 10)
      const invalid = types.find((type) => !/^(image|video|audio|\..+)$/.test(type))
      if (invalid !== undefined) {
        fail(element, `"${invalid}" is not a file type. Use "image", "video", "audio" or ".pdf".`)
      }
    }
    return compact<APIFileUploadComponent>({
      type: ComponentType.FileUpload,
      custom_id: options.customId,
      min_values: options.minValues,
      max_values: options.maxValues,
      required: options.required,
      file_types: types && [...types],
    })
  })
