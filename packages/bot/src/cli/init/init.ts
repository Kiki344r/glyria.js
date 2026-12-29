import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { CliError } from "../cliError.js"
import { bold, output } from "../output.js"
import { mergeGitignore } from "./mergeGitignore.js"
import { packageJson } from "./packageJson.js"
import { template } from "./template.js"

/**
 * `glyria init`: creates a project in the current folder, or in a new one. Nothing is written when
 * a file would be overwritten. `package.json`, `.gitignore` and `.env` can already exist, since npm,
 * GitHub and the developer create them first: they are completed or kept.
 * @param name - Folder of the project
 */
export const init = async (name?: string): Promise<void> => {
  const root = resolve(name ?? ".")
  const read = (path: string): string | undefined =>
    existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : undefined

  const files = new Map(template())
  const conflicts = [...files.keys()].filter((path) => existsSync(join(root, path)))
  if (conflicts.length) {
    throw new CliError(
      `These files already exist, so nothing was created:\n${conflicts.join("\n")}\nUse another folder: \`glyria init my-bot\`.`,
    )
  }
  files.set("package.json", packageJson(basename(root), read("package.json")))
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
