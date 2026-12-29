import { isAbsolute, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

/** First line of a stack that is in the code of the bot, as `src/commands/ban.ts:3:5`. */
const findLocation = (stack: string, root: string): string | undefined => {
  for (const [, place] of stack.matchAll(/^\s+at (?:.*\()?(.+:\d+:\d+)\)?$/gm)) {
    const path = place!.startsWith("file:") ? fileURLToPath(place!) : place!
    const local = relative(root, path)
    const isOutside = local.startsWith("..") || isAbsolute(local)
    if (!isOutside && !local.split(sep).includes("node_modules")) return local
  }
  return undefined
}

/** Explains why a file of the bot cannot be imported, without the internals of the loader. */
export const explainError = (error: unknown, root: string): string => {
  if (!(error instanceof Error)) return `It threw ${String(error)} while loading.`

  // Written by jiti: "ParseError: Unexpected token \n /path/file.ts:3:7"
  const syntax = /^ParseError: (.*?)\s*\n\s*(.+:\d+:\d+)/.exec(error.message)
  if (syntax) return `Syntax error at ${relative(root, syntax[2]!)}: ${syntax[1]}`

  const code = (error as NodeJS.ErrnoException).code
  if (code === "MODULE_NOT_FOUND" || code === "ERR_MODULE_NOT_FOUND") {
    const name = /^Cannot find (?:module|package) '([^']+)'/.exec(error.message)?.[1] ?? "a module"
    const isFile = name.startsWith(".") || isAbsolute(name)
    const shown = isAbsolute(name) ? relative(root, name) : name
    const help = isFile
      ? "Check the path of the import."
      : "Install the package. Path aliases of tsconfig.json do not work: import your own files with a relative path."
    return `Cannot find \`${shown}\`. ${help}`
  }

  const location = findLocation(error.stack ?? "", root)
  return `${error.name}: ${error.message}${location ? `\nat ${location}` : ""}`
}
