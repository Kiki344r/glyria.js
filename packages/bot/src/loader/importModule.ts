import { join } from "node:path"
import { pathToFileURL } from "node:url"
import type { ProjectFiles } from "./layout.js"

/** Compiled sources, which make the next start faster. Each version of a file adds one. */
export const cacheFolder = (root: string): string => join(root, ".glyria", "cache")

/** Imports a file of the bot, and returns its exports. */
export type ImportModule = (path: string) => Promise<Record<string, unknown>>

/** TypeScript sources go through jiti, which leaves the packages to Node.js. */
export const createImporter = async (root: string, files: ProjectFiles): Promise<ImportModule> => {
  // Shows the lines of the TypeScript files in the errors.
  process.setSourceMapsEnabled(true)
  if (files === "build") return (path) => import(pathToFileURL(path).href)
  const { createJiti } = await import("jiti")
  const jiti = createJiti(join(root, "glyria.config.ts"), {
    fsCache: cacheFolder(root),
    sourceMaps: true,
    interopDefault: false,
    // Exactly the framework that runs the bot, even if another copy is installed.
    virtualModules: { "@glyria/bot": await import("../index.js") },
  })
  return (path) => jiti.import(path)
}
