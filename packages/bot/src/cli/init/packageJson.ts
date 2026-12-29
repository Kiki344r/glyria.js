import { CliError } from "../cliError.js"
import { version } from "../version.js"

interface Manifest {
  name?: string
  type?: string
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  [field: string]: unknown
}

const scripts = {
  dev: "glyria dev",
  deploy: "glyria deploy",
  build: "glyria build",
  start: "glyria start",
}

const devDependencies = { "@types/node": "^22.0.0", typescript: "^6.0.0" }

/** npm refuses capitals, spaces and most symbols. */
const packageName = (folder: string): string =>
  folder
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|-+$/g, "") || "my-bot"

const parse = (text: string): Manifest => {
  try {
    return JSON.parse(text) as Manifest
  } catch (error) {
    throw new CliError(`package.json is not valid JSON: ${(error as Error).message}`, {
      cause: error,
    })
  }
}

/**
 * Content of `package.json`. In an existing one, such as after `npm install @glyria/bot`, only
 * missing entries are added, and `type`, which a bot needs.
 */
export const packageJson = (folder: string, existing?: string): string => {
  const manifest: Manifest = existing
    ? parse(existing)
    : { name: packageName(folder), private: true }
  const { dependencies, devDependencies: tools, scripts: known, ...rest } = manifest
  const completed: Manifest = {
    ...rest,
    type: "module",
    scripts: { ...scripts, ...known },
    dependencies: { "@glyria/bot": `^${version}`, ...dependencies },
    devDependencies: { ...devDependencies, ...tools },
  }
  return `${JSON.stringify(completed, null, 2)}\n`
}
