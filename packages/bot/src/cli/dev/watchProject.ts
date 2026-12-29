import { basename, relative, sep } from "node:path"
import { watch } from "chokidar"

/** Editors and formatters write several files, or the same one twice, for a single save. */
const quietTime = 100

const watched = new Set(["src", "glyria.config.ts", ".env"])

/** Files that editors create next to the real ones. */
const isTemporary = (path: string): boolean => {
  const name = basename(path)
  return /~$|\.sw.$|\.tmp$|^4913$|^#.*#$/.test(name) || (name.startsWith(".") && name !== ".env")
}

/**
 * Watches the files that make the bot.
 * @param onChange - Called with the files changed together, relative to the project
 * @returns Stops watching
 */
export const watchProject = (
  root: string,
  onChange: (files: string[]) => void,
): (() => Promise<void>) => {
  const changed = new Set<string>()
  let timer: NodeJS.Timeout | undefined
  // The folder is watched instead of its files, so that .env can be created later.
  const watcher = watch(root, {
    ignoreInitial: true,
    ignored: (path) => {
      const file = relative(root, path)
      return file !== "" && (!watched.has(file.split(sep)[0]!) || isTemporary(path))
    },
  })
  watcher.on("all", (event, path) => {
    if (event === "addDir" || event === "unlinkDir") return
    changed.add(relative(root, path))
    clearTimeout(timer)
    timer = setTimeout(() => {
      const files = [...changed].sort()
      changed.clear()
      onChange(files)
    }, quietTime)
  })
  return () => {
    clearTimeout(timer)
    return watcher.close()
  }
}
