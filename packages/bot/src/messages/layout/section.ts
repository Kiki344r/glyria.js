import type { Encodable } from "@glyria/core"
import type {
  APISectionAccessoryComponent,
  APISectionComponent,
  APITextDisplayComponent,
} from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, encode, encodeAll } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { checkCount, fail } from "../shared/checks.js"

/** Options of {@link section}. */
export interface SectionOptions {
  /** Shown beside the text: a button, a thumbnail or an overflow menu. */
  accessory: Encodable<APISectionAccessoryComponent>
}

/**
 * One to three text displays with an accessory beside them.
 * @example
 * import { button, section, textDisplay } from "@glyria/bot"
 *
 * const pick = section(
 *   { accessory: button({ customId: "pick", label: "Pick", style: "primary" }) },
 *   textDisplay("Choose your role"),
 * )
 */
export const section = (
  options: SectionOptions,
  ...texts: readonly Encodable<APITextDisplayComponent>[]
): MessageBuilder<APISectionComponent> =>
  builder(() => {
    const element = "Section"
    if (!options.accessory) fail(element, "`accessory` is required: a button or a thumbnail.")
    checkCount(element, "text displays", texts.length, 1, 3)
    return {
      type: ComponentType.Section,
      components: encodeAll(texts),
      accessory: encode(options.accessory),
    }
  })
