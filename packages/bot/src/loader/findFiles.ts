import { existsSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { baseFolder, extension, type FolderName, type ProjectFiles } from "./layout.js"

/** Files that live next to the code but are not part of the bot. */
const isIgnored = (name: string): boolean =>
  name.startsWith(".") || /\.(?:d|test|spec)\.[cm]?[jt]s$/.test(name)

/** Lists the files of a folder of the bot and its subfolders, always in the same order. */
export const findFiles = (
  root: string,
  files: ProjectFiles,
  folder: FolderName,
): { found: string[]; skipped: string[] } => {
  const found: string[] = []
  const skipped: string[] = []
  const visit = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      if (isIgnored(name)) continue
      const path = join(directory, name)
      if (statSync(path).isDirectory()) visit(path)
      else if (name.endsWith(extension(files))) found.push(path)
      // Code that would never run, without any sign of it.
      else if (/\.[cm]?[jt]sx?$/.test(name)) skipped.push(path)
    }
  }
  const start = join(baseFolder(root, files), "src", folder)
  if (existsSync(start)) visit(start)
  return { found, skipped }
}
