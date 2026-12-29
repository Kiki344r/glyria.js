import { execFile, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { promisify } from "node:util"
import { binaryPath, type Package, readPackages, targets } from "./packages.js"

/** Runs `npm` in a folder and returns its output. Replaced in the tests. */
export type Npm = (args: string[], folder: string) => Promise<string>

export interface PublishOptions {
  root: string
  /** dist-tag, such as `v2-dev`. */
  tag: string
  dryRun: boolean
  npm?: Npm
  log?: (message: string) => void
}

/** The package that depends on the executables of every platform. */
const nativeConsumer = "@glyria/socket"

/** Gives the terminal to npm, which asks for the second factor of the account when it publishes. */
const runInTerminal = async (args: string[], cwd: string, shell: boolean): Promise<void> => {
  // Ctrl+C stops npm only, so that the files changed for the publication are restored.
  const ignore = (): void => undefined
  process.on("SIGINT", ignore)
  try {
    const [code] = (await once(spawn("npm", args, { cwd, shell, stdio: "inherit" }), "exit")) as [
      number | null,
    ]
    if (code !== 0) {
      throw new Error(
        "npm stopped. Run the same command again: it skips what is already published.",
      )
    }
  } finally {
    process.off("SIGINT", ignore)
  }
}

const runNpm: Npm = async (args, folder) => {
  // npm is a .cmd file on Windows, which needs a shell. The arguments come from our manifests.
  const shell = process.platform === "win32"
  if (args[0] === "publish") {
    await runInTerminal(args, folder, shell)
    return ""
  }
  const { stdout } = await promisify(execFile)("npm", args, { cwd: folder, shell })
  return stdout
}

/**
 * Adds the executables to the optional dependencies of the package that runs them. Only for the
 * publication: in the repository, npm could not install versions that are not published yet.
 */
const addNatives = (entry: Package): Package => {
  if (entry.manifest.name !== nativeConsumer) return entry
  const natives = targets.map(({ name }) => [`@glyria/${name}`, entry.manifest.version])
  const optionalDependencies = Object.fromEntries(natives) as Record<string, string>
  return { ...entry, manifest: { ...entry.manifest, optionalDependencies } }
}

/** Public packages, the dependencies of a package before it. */
export const publicationOrder = (packages: Package[]): Package[] => {
  const byName = new Map(packages.map((entry) => [entry.manifest.name, entry]))
  const ordered = new Set<Package>()
  const visit = (entry: Package, path: string[]): void => {
    if (ordered.has(entry)) return
    const { name } = entry.manifest
    if (path.includes(name)) throw new Error(`Circular dependency: ${[...path, name].join(" > ")}`)
    for (const dependency of Object.keys(dependenciesOf(entry))) {
      const found = byName.get(dependency)
      if (found) visit(found, [...path, name])
    }
    ordered.add(entry)
  }
  for (const entry of packages) if (!entry.manifest.private) visit(entry, [])
  return [...ordered]
}

const dependenciesOf = ({ manifest }: Package): Record<string, string> => ({
  ...manifest.dependencies,
  ...manifest.peerDependencies,
  ...manifest.optionalDependencies,
})

/** Everything that would make the publication wrong, before anything is published. */
const problems = (root: string, packages: Package[], tag: string): string[] => {
  // The version of the executables is the one of the package that runs them.
  const version = packages.find(({ manifest }) => manifest.name === nativeConsumer)?.manifest
    .version
  if (!version) return [`The package ${nativeConsumer} is missing.`]
  const found: string[] = []
  if (tag === "latest" && version.includes("-")) {
    found.push(`${version} is a pre-release: it cannot take the "latest" dist-tag.`)
  }
  const names = new Set(packages.map(({ manifest }) => manifest.name))
  for (const entry of packages) {
    const { name } = entry.manifest
    if (entry.manifest.version !== version) {
      found.push(`${name} is version ${entry.manifest.version} instead of ${version}.`)
    }
    for (const [dependency, wanted] of Object.entries(dependenciesOf(entry))) {
      if (names.has(dependency) && wanted !== version) {
        found.push(`${name} depends on ${dependency} ${wanted} instead of ${version}.`)
      }
    }
  }
  for (const { folder, manifest } of packages) {
    if (manifest.files?.includes("dist") && !existsSync(join(folder, "dist", "index.js"))) {
      found.push(`${manifest.name} is not compiled: run npm run build.`)
    }
  }
  for (const target of targets) {
    const path = binaryPath(root, target)
    if (!names.has(`@glyria/${target.name}`)) {
      found.push(`The package @glyria/${target.name} is missing.`)
    } else if (!existsSync(path)) {
      found.push(`${path} is missing: run scripts/build-native.ts.`)
    } else if (!readFileSync(path).includes(version)) {
      found.push(`${path} was not built as ${version}: run scripts/build-native.ts.`)
    }
  }
  return found
}

const isPublished = async (npm: Npm, { folder, manifest }: Package): Promise<boolean> => {
  const spec = `${manifest.name}@${manifest.version}`
  try {
    // Empty when the package exists, but not this version.
    return (await npm(["view", spec, "version"], folder)).trim() !== ""
  } catch (error) {
    if (String((error as { stderr?: string }).stderr).includes("E404")) return false
    throw error
  }
}

const publishPackage = async (npm: Npm, entry: Package, args: string[]): Promise<void> => {
  if (entry.manifest.name !== nativeConsumer) {
    await npm(args, entry.folder)
    return
  }
  const file = join(entry.folder, "package.json")
  const original = readFileSync(file, "utf8")
  writeFileSync(file, `${JSON.stringify(entry.manifest, null, 2)}\n`)
  try {
    await npm(args, entry.folder)
  } finally {
    writeFileSync(file, original)
  }
}

/** Publishes every public package that npm does not have yet. */
export const publish = async (options: PublishOptions): Promise<void> => {
  const { root, tag, dryRun, npm = runNpm, log = console.log } = options
  const packages = publicationOrder(readPackages(root).map(addNatives))
  const found = problems(root, packages, tag)
  if (found.length) throw new Error(`Nothing was published.\n${found.join("\n")}`)

  for (const entry of packages) {
    const spec = `${entry.manifest.name}@${entry.manifest.version}`
    if (await isPublished(npm, entry)) {
      log(`${spec} is already on npm`)
      continue
    }
    const args = ["publish", "--access", "public", "--tag", tag]
    if (dryRun) args.push("--dry-run")
    await publishPackage(npm, entry, args)
    log(`${dryRun ? "Would publish" : "Published"} ${spec} as ${tag}`)
  }
}
