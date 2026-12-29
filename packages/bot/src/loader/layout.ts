import { join } from "node:path"

/**
 * Which files are loaded: the TypeScript sources, or the ones compiled by `glyria build`, which
 * have the same layout inside `dist/`.
 */
export type ProjectFiles = "sources" | "build"

export const configName = "glyria.config"
export const buildFolder = "dist"

/** Folders of a bot, with what their files export. */
export const folders = {
  commands: { kind: "command", example: "export default new GlyriaCommand()" },
  events: { kind: "event", example: "export default new GlyriaEvent()" },
  components: { kind: "component", example: "export default new GlyriaComponent()" },
} as const

export type FolderName = keyof typeof folders

/** Extension of the files to load. */
export const extension = (files: ProjectFiles): string => (files === "sources" ? ".ts" : ".js")

/** Folder that contains `glyria.config` and `src`. */
export const baseFolder = (root: string, files: ProjectFiles): string =>
  files === "sources" ? root : join(root, buildFolder)
