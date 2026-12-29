import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { ask, canAsk } from "../ask.js"
import { CliError } from "../cliError.js"
import { bold, output } from "../output.js"
import { mergeGitignore } from "./mergeGitignore.js"
import { packageJson } from "./packageJson.js"
import { template } from "./template.js"
import { type Tool, type ToolName, tools } from "./tools.js"

/** Tools to set up. */
export type InitOptions = Partial<Record<ToolName, boolean>>

/**
 * `glyria init`: creates a project in the current folder, or in a new one. Nothing is written when
 * a file would be overwritten. `package.json`, `.gitignore` and `.env` can already exist, since npm,
 * GitHub and the developer create them first: they are completed or kept.
 * @param name - Folder of the project
 * @param options - Tools to set up. With at least one, nothing is asked
 * @param question - Asks a question, when someone can answer
 */
export const init = async (
  name?: string,
  options: InitOptions = {},
  question: typeof ask | undefined = canAsk() ? ask : undefined,
): Promise<void> => {
  const root = resolve(name ?? ".")
  const read = (path: string): string | undefined =>
    existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : undefined

  const files = new Map(template())
  refuseConflicts([...files.keys()].filter((path) => existsSync(join(root, path))))
  const chosen = await chooseTools(root, options, question)
  for (const tool of chosen) {
    refuseConflicts(configurationOf(tool, root))
    for (const [path, content] of Object.entries(tool.files)) files.set(path, content)
  }
  files.set("package.json", packageJson(basename(root), read("package.json"), chosen))
  files.set(".gitignore", mergeGitignore(read(".gitignore")))
  const environment = files.get(".env.example")!
  if (read(".env") === undefined) files.set(".env", environment)

  for (const [path, content] of files) {
    const target = join(root, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  output.success(`Your bot is ready in ${bold(root)}`)
  output.plain(nextSteps(relative(process.cwd(), root), existsSync(join(root, "node_modules"))))
}

const refuseConflicts = (paths: readonly string[]): void => {
  if (!paths.length) return
  throw new CliError(
    `These files already exist, so nothing was created:\n${paths.join("\n")}\nUse another folder: \`glyria init my-bot\`.`,
  )
}

const configurationOf = ({ configuration }: Tool, root: string): string[] =>
  existsSync(root) ? readdirSync(root).filter((name) => configuration.test(name)) : []

const chooseTools = async (
  root: string,
  options: InitOptions,
  question: typeof ask | undefined,
): Promise<Tool[]> => {
  const names = Object.keys(tools) as ToolName[]
  if (!question || names.some((name) => options[name])) {
    return names.filter((name) => options[name]).map((name) => tools[name])
  }
  const chosen: Tool[] = []
  for (const tool of names.map((name) => tools[name])) {
    // The project already has it, with its own rules.
    if (configurationOf(tool, root).length) continue
    const answer = await question(tool.question)
    if (answer === undefined) throw new CliError("Cancelled, so nothing was created.")
    if (answer) chosen.push(tool)
  }
  return chosen
}

const nextSteps = (folder: string, isInstalled: boolean): string => {
  const manager = packageManager()
  const steps = [
    ...(folder ? [`cd ${/\s/.test(folder) ? `"${folder}"` : folder}`] : []),
    `${manager} install${isInstalled ? "   (adds TypeScript)" : ""}`,
    "Paste the token of your bot in .env",
    `${manager} run deploy   registers the command /ping`,
    `${manager} run dev      starts the bot`,
  ]
  return `\n${bold("Next steps")}\n${steps.map((step, index) => `  ${index + 1}. ${step}`).join("\n")}`
}

/** The one that runs this command, such as `pnpm/9.1.0 node/v22.0.0 linux x64`. */
const packageManager = (): string => {
  const name = process.env["npm_config_user_agent"]?.split("/")[0]
  return name && ["pnpm", "yarn", "bun"].includes(name) ? name : "npm"
}
