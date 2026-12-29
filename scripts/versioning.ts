import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Manifest, readPackages } from "./packages.js"

const semver = /^\d+\.\d+\.\d+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/

const dependencyFields = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const

type Versioned = Manifest & { devDependencies?: Record<string, string> }

/** `2.0.0-dev.0` becomes `2.0.0-dev.1`, and a release `2.0.0` becomes `2.0.1-dev.0`. */
const nextPrerelease = (versions: Set<string>): string => {
  const [current, ...others] = versions
  if (!current || others.length) {
    throw new Error(
      `The packages have different versions (${[...versions].join(", ")}). Give the version to set instead of "prerelease".`,
    )
  }
  const numbered = /^(.*-.*\.)(\d+)$/.exec(current)
  if (numbered) return `${numbered[1]}${Number(numbered[2]) + 1}`
  const release = /^(\d+\.\d+\.)(\d+)$/.exec(current)
  if (release) return `${release[1]}${Number(release[2]) + 1}-dev.0`
  throw new Error(`Cannot tell what follows ${current}. Give the version to set.`)
}

/**
 * Sets one version in every package, and in their dependencies on each other. Only the
 * `package.json` files change.
 *
 * @param target - A version, or `prerelease`
 * @returns The new version
 */
export const setVersion = (root: string, target: string): string => {
  const packages = readPackages(root)
  const version =
    target === "prerelease"
      ? nextPrerelease(new Set(packages.map(({ manifest }) => manifest.version)))
      : target
  if (!semver.test(version)) {
    throw new Error(`"${target}" is not a version, such as 2.0.0-dev.1, nor "prerelease".`)
  }
  const names = new Set(packages.map(({ manifest }) => manifest.name))
  for (const { folder, manifest } of packages) {
    const content: Versioned = { ...manifest, version }
    for (const field of dependencyFields) {
      const dependencies = content[field]
      if (!dependencies) continue
      content[field] = Object.fromEntries(
        Object.entries(dependencies).map(([name, range]) => [
          name,
          names.has(name) ? `${/^[\^~]?/.exec(range)![0]}${version}` : range,
        ]),
      )
    }
    writeFileSync(join(folder, "package.json"), `${JSON.stringify(content, null, 2)}\n`)
  }
  return version
}
