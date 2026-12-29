import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, renameSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, relative } from "node:path"
import { findFiles } from "../../loader/findFiles.js"
import { buildFolder, configName, type FolderName, folders } from "../../loader/layout.js"
import { checkProject } from "../../loader/loadProject.js"
import { CliError } from "../cliError.js"
import { output } from "../output.js"

/** Same depth as `dist`, so that the source maps stay right after the move. */
const temporaryFolder = ".glyria-build"

/**
 * `glyria build`: compiles the project with its own TypeScript. `dist/` is replaced only once
 * everything succeeded, so a failure keeps the previous build, and deleted commands disappear.
 */
export const build = async (): Promise<void> => {
  const root = process.cwd()
  const started = performance.now()
  checkProject(root, "sources")
  if (!existsSync(join(root, "tsconfig.json"))) {
    throw new CliError(
      "There is no tsconfig.json. Copy the one of a new project, made with `glyria init`.",
    )
  }
  const compiler = findCompiler(root)
  await checkAliases(root, compiler)
  const temporary = join(root, temporaryFolder)
  rmSync(temporary, { recursive: true, force: true })
  try {
    if ((await compile(root, compiler)) !== 0) {
      throw new CliError("The build failed: fix the errors above. dist/ was not changed.")
    }
    checkOutput(root, temporary)
    const dist = join(root, buildFolder)
    rmSync(dist, { recursive: true, force: true })
    renameSync(temporary, dist)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
  const seconds = ((performance.now() - started) / 1_000).toFixed(1)
  output.success(`Built in ${buildFolder}/ (${seconds} s). Run \`glyria start\` to start the bot.`)
}

const findCompiler = (root: string): string => {
  const require = createRequire(join(root, "package.json"))
  try {
    const manifest = require.resolve("typescript/package.json")
    const { bin } = require(manifest) as { bin: { tsc: string } }
    return join(dirname(manifest), bin.tsc)
  } catch (error) {
    throw new CliError("TypeScript is missing. Install it: `npm install -D typescript`.", {
      cause: error,
    })
  }
}

/** Node.js would not find the files behind an alias, since the compiler leaves imports as is. */
const checkAliases = async (root: string, compiler: string): Promise<void> => {
  const child = spawn(process.execPath, [compiler, "--showConfig"], {
    cwd: root,
    stdio: ["ignore", "pipe", "ignore"],
  })
  let text = ""
  child.stdout.on("data", (chunk: Buffer) => (text += chunk.toString()))
  // An invalid file is reported by the compilation itself.
  if ((await exitCode(child)) !== 0) return
  const { compilerOptions } = JSON.parse(text) as { compilerOptions?: { paths?: object } }
  const [alias] = Object.keys(compilerOptions?.paths ?? {})
  if (alias === undefined) return
  throw new CliError(
    `Remove \`paths\` from tsconfig.json: Node.js does not know the alias \`${alias}\`. Import your own files with a relative path, such as \`../utils/format.js\`.`,
  )
}

/** Options that decide where the files go, whatever the tsconfig.json says. */
const compilerOptions = [
  ["--outDir", temporaryFolder],
  ["--rootDir", "."],
  ["--noEmit", "false"],
  ["--emitDeclarationOnly", "false"],
  ["--allowImportingTsExtensions", "false"],
  ["--declaration", "false"],
  ["--declarationMap", "false"],
  ["--composite", "false"],
  ["--incremental", "false"],
  ["--sourceMap", "true"],
].flat()

const compile = (root: string, compiler: string): Promise<number> => {
  // The compiler shows its errors itself, with colors in a terminal.
  const args = [compiler, "--project", "tsconfig.json", ...compilerOptions]
  return exitCode(spawn(process.execPath, args, { cwd: root, stdio: "inherit" }))
}

const exitCode = async (child: ReturnType<typeof spawn>): Promise<number> => {
  const [code] = (await once(child, "exit")) as [number | null]
  return code ?? 1
}

/** A file left out of `include` would be missing from the bot without any error. */
const checkOutput = (root: string, compiled: string): void => {
  const names = Object.keys(folders) as FolderName[]
  const sources = [
    join(root, `${configName}.ts`),
    ...names.flatMap((name) => findFiles(root, "sources", name).found),
  ].map((path) => relative(root, path))
  const missing = sources.filter((path) => !existsSync(join(compiled, path.replace(/ts$/, "js"))))
  if (!missing.length) return
  throw new CliError(
    `These files were not compiled:\n${missing.join("\n")}\nAdd them to \`include\` in tsconfig.json: \`"include": ["glyria.config.ts", "src"]\`.`,
  )
}
