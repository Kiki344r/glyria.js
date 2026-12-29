import { suggest } from "../cli/suggest.js"
import type { GlyriaConfig } from "../config/config.js"

/** The compiler checks that no field is missing. */
const fields: Record<keyof GlyriaConfig, true> = {
  intents: true,
  presence: true,
  cache: true,
  store: true,
  theme: true,
}

const example = "export default defineGlyriaConfig({ intents: [] })"

/**
 * Finds what is wrong with the exports of `glyria.config.ts`. Types show it in an editor, but
 * nothing checks them when the bot starts.
 */
export const checkConfig = (exports: Record<string, unknown>): string | undefined => {
  const config = exports["default"]
  if (config === undefined) return `It has no default export. Add \`${example}\`.`
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return `Its default export is not a configuration. Write \`${example}\`.`
  }
  const known = Object.keys(fields)
  const unknown = Object.keys(config).filter((name) => !known.includes(name))
  if (!unknown.length) return undefined
  const lines = unknown.map((name) => `Unknown field \`${name}\`.${suggest(name, known)}`)
  return [...lines, `Known fields: ${known.join(", ")}.`].join("\n")
}
