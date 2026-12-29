import type { Encodable } from "@glyria/core"
import { builder, encode } from "./builder.js"
import type { MessageBuilder } from "./builder.js"
import { checkRange } from "./checks.js"

/**
 * Gives a component a numeric identifier, to find it again in an interaction or a message. Without
 * it, Discord numbers the components itself. It is not the `customId`.
 * @param component - Any component
 * @param id - Unique in the message, from 1 to 2147483647
 * @example
 * import { textDisplay, withId } from "@glyria/bot"
 *
 * const score = withId(textDisplay("Score: 0"), 10)
 */
export const withId = <Data extends { id?: number }>(
  component: Encodable<Data>,
  id: number,
): MessageBuilder<Data> =>
  builder(() => {
    checkRange("Component", "id", id, 0, 2 ** 31 - 1)
    return { ...encode(component), id }
  })
