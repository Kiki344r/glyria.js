import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

/** Published next to `dist/`. */
const folder = fileURLToPath(new URL("../../../template", import.meta.url))

/** npm leaves some names out of the packages, so they are stored under another one. */
const realNames: Record<string, string> = { _env: ".env.example" }

/** Files of a new project, with their content. */
export const template = (): [path: string, content: string][] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => {
      const name = relative(folder, path).split(sep).join("/")
      return [realNames[name] ?? name, readFileSync(path, "utf8")]
    })
