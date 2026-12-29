import { createRequire } from "node:module"

/** Version of Glyria.js, shared by all its packages. */
export const { version } = createRequire(import.meta.url)("../../package.json") as {
  version: string
}
