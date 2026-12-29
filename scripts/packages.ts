import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

/** Root of the repository. */
export const repository = fileURLToPath(new URL("..", import.meta.url))

export interface Manifest {
  name: string
  version: string
  private?: boolean
  files?: string[]
  os?: string[]
  cpu?: string[]
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

export interface Package {
  folder: string
  manifest: Manifest
}

export const readManifest = (folder: string): Manifest =>
  JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Manifest

/** The packages of `packages/`. */
export const readPackages = (root: string): Package[] =>
  readdirSync(join(root, "packages"))
    .map((name) => join(root, "packages", name))
    .filter((folder) => existsSync(join(folder, "package.json")))
    .map((folder) => ({ folder, manifest: readManifest(folder) }))

/** Platforms that have an `@glyria/native-<os>-<arch>` package, with their Go names. */
export const targets = (
  [
    ["linux", "linux"],
    ["darwin", "darwin"],
    ["win32", "windows"],
  ] as const
).flatMap(([platform, goos]) =>
  (
    [
      ["x64", "amd64"],
      ["arm64", "arm64"],
    ] as const
  ).map(([arch, goarch]) => ({
    name: `native-${platform}-${arch}`,
    platform,
    arch,
    goos,
    goarch,
    file: platform === "win32" ? "glyria.exe" : "glyria",
  })),
)

export type Target = (typeof targets)[number]

/** Path of the executable inside its package. */
export const binaryPath = (root: string, target: Target): string =>
  join(root, "packages", target.name, "bin", target.file)
