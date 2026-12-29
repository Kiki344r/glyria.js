import { CliError } from "../cli/cliError.js"

/** Something wrong in the files of a bot. */
export interface Problem {
  /** Files concerned, relative to the project. */
  files: readonly string[]
  /** What is wrong, and how to fix it. */
  message: string
}

const describe = ({ files, message }: Problem): string => {
  // A shared file with an error breaks everything that imports it.
  const shown = files.length > 3 ? [...files.slice(0, 2), `${files.length - 2} other files`] : files
  return `${shown.join(", ")}\n  ${message.replaceAll("\n", "\n  ")}`
}

/** All the problems found while loading a bot. */
export class ProjectError extends CliError {
  override readonly name = "ProjectError"

  constructor(readonly problems: readonly Problem[]) {
    const title =
      problems.length === 1
        ? "Your bot has a problem to fix:"
        : `Your bot has ${problems.length} problems to fix:`
    super([title, ...problems.map(describe)].join("\n\n"))
  }
}

/** Joins the files that fail for the same reason, such as a shared file with a syntax error. */
export const mergeProblems = (problems: readonly Problem[]): Problem[] => {
  const merged = new Map<string, string[]>()
  for (const { files, message } of problems) {
    merged.set(message, [...(merged.get(message) ?? []), ...files])
  }
  return [...merged].map(([message, files]) => ({ files, message }))
}
