import { existsSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { CliError } from "../cli/cliError.js"
import type { GlyriaConfig } from "../config/config.js"
import type { GlyriaHandler } from "../runtime/handler.js"
import { checkConfig } from "./checkConfig.js"
import { explainError } from "./explainError.js"
import { findDuplicates, type LoadedFile } from "./findDuplicates.js"
import { findFiles } from "./findFiles.js"
import { createImporter, type ImportModule } from "./importModule.js"
import {
  baseFolder,
  configName,
  extension,
  type FolderName,
  folders,
  type ProjectFiles,
} from "./layout.js"
import { inspectHandler } from "./inspectHandler.js"
import { mergeProblems, type Problem, ProjectError } from "./problems.js"

/** Content of a bot project. */
export interface Project {
  config: GlyriaConfig
  handlers: GlyriaHandler[]
}

/**
 * Checks that a folder is a bot project that Node.js can run.
 * @throws {@link CliError}
 */
export const checkProject = (root: string, files: ProjectFiles): void => {
  const config = join(baseFolder(root, files), configName + extension(files))
  if (!existsSync(config)) {
    throw new CliError(
      files === "build"
        ? "There is no build in dist/. Run `glyria build` first."
        : `There is no glyria.config.ts in ${root}.\nRun this command in the folder of your bot, or create one with \`glyria init\`.`,
    )
  }
  const manifest = join(root, "package.json")
  const { type } = existsSync(manifest)
    ? (JSON.parse(readFileSync(manifest, "utf8")) as { type?: string })
    : {}
  if (type !== "module") {
    throw new CliError(
      'Add `"type": "module"` to package.json: Node.js needs it to run the files of your bot.',
    )
  }
}

/** Loads the configuration and every handler, and reports all the problems together. */
export const loadProject = async (root: string, files: ProjectFiles): Promise<Project> => {
  checkProject(root, files)
  const importModule = await createImporter(root, files)
  const problems: Problem[] = []
  const config = await loadConfig(root, files, importModule, problems)
  const names = Object.keys(folders) as FolderName[]
  const handlers = await loadHandlers(root, files, names, importModule, problems)
  if (problems.length) throw new ProjectError(mergeProblems(problems))
  return { config, handlers }
}

/** Loads only the commands, without running the rest of the bot. */
export const loadCommands = async (root: string, files: ProjectFiles): Promise<GlyriaHandler[]> => {
  checkProject(root, files)
  const importModule = await createImporter(root, files)
  const problems: Problem[] = []
  const handlers = await loadHandlers(root, files, ["commands"], importModule, problems)
  if (problems.length) throw new ProjectError(mergeProblems(problems))
  return handlers
}

const loadConfig = async (
  root: string,
  files: ProjectFiles,
  importModule: ImportModule,
  problems: Problem[],
): Promise<GlyriaConfig> => {
  const path = join(baseFolder(root, files), configName + extension(files))
  const report = (message: string): GlyriaConfig => {
    problems.push({ files: [relative(root, path)], message })
    return {}
  }
  try {
    const exports = await importModule(path)
    const problem = checkConfig(exports)
    return problem ? report(problem) : (exports["default"] as GlyriaConfig)
  } catch (error) {
    return report(explainError(error, root))
  }
}

const loadHandlers = async (
  root: string,
  files: ProjectFiles,
  names: readonly FolderName[],
  importModule: ImportModule,
  problems: Problem[],
): Promise<GlyriaHandler[]> => {
  const loaded: LoadedFile[] = []
  for (const folder of names) {
    const { found, skipped } = findFiles(root, files, folder)
    if (files === "sources") {
      for (const path of skipped) {
        const message = "Only .ts files are loaded. Rename it, or move it out of this folder."
        problems.push({ files: [relative(root, path)], message })
      }
    }
    for (const path of found) {
      const file = relative(root, path)
      try {
        const handler = (await importModule(path))["default"]
        const problem = checkHandler(handler, folder)
        if (problem) problems.push({ files: [file], message: problem })
        else loaded.push(inspect(file, handler as GlyriaHandler))
      } catch (error) {
        const message = error instanceof DefinitionError ? error.message : explainError(error, root)
        problems.push({ files: [file], message })
      }
    }
  }
  problems.push(...findDuplicates(loaded))
  return loaded.map(({ handler }) => handler)
}

/** The message of the definition says everything, while other errors come from the code. */
class DefinitionError extends Error {}

const inspect = (file: string, handler: GlyriaHandler): LoadedFile => {
  try {
    return { file, handler, identity: inspectHandler(handler) }
  } catch (error) {
    throw new DefinitionError((error as Error).message, { cause: error })
  }
}

/** Kinds are compared instead of classes: a bot can end up with two copies of the package. */
const checkHandler = (handler: unknown, folder: FolderName): string | undefined => {
  const { kind, example } = folders[folder]
  if (handler === undefined) {
    return `It has no default export. Add \`${example}\`, or move the file out of src/${folder}.`
  }
  const found = (handler as { kind?: unknown } | null)?.kind
  if (found === kind) return undefined
  const other = Object.entries(folders).find(([, candidate]) => candidate.kind === found)
  return other
    ? `It exports ${article(other[1].kind)}. Move the file to src/${other[0]}.`
    : `Its default export is not ${article(kind)}. Write \`${example}\`, or move the file out of src/${folder}.`
}

const article = (kind: string): string => `${kind === "event" ? "an" : "a"} ${kind}`
