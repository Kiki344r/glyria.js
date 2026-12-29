import type { GlyriaHandler } from "../runtime/handler.js"
import type { Identity } from "./inspectHandler.js"
import type { Problem } from "./problems.js"

export interface LoadedFile {
  file: string
  handler: GlyriaHandler
  identity: Identity | undefined
}

/** Reports the handlers that Discord, or a click, could not tell apart. */
export const findDuplicates = (loaded: readonly LoadedFile[]): Problem[] => {
  const users = new Map<string, { label: string; files: string[] }>()
  for (const { file, identity } of loaded) {
    if (!identity) continue
    const found = users.get(identity.key)
    if (found) found.files.push(file)
    else users.set(identity.key, { label: identity.label, files: [file] })
  }
  return [...users.values()]
    .filter(({ files }) => files.length > 1)
    .map(({ label, files }) => ({
      files,
      message: `They define ${label} more than once. Rename one of them, or delete it.`,
    }))
}
