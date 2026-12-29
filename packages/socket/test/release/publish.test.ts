import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { binaryPath, type Manifest, targets } from "../../../../scripts/packages.js"
import { type Npm, publish } from "../../../../scripts/publication.js"

const version = "2.0.0-dev.3"
let root: string
let calls: string[]
let published: Set<string>
let socketAtPublication: Manifest | undefined

const write = (name: string, manifest: Partial<Manifest> = {}): void => {
  const folder = join(root, "packages", name)
  mkdirSync(folder, { recursive: true })
  const content = { name: `@glyria/${name}`, version, ...manifest }
  writeFileSync(join(folder, "package.json"), JSON.stringify(content))
}

const npm: Npm = async ([command, ...args], folder) => {
  const name = basename(folder)
  if (command === "view") {
    if (published.has(name)) return `${version}\n`
    throw Object.assign(new Error("npm view"), { stderr: "npm error code E404" })
  }
  calls.push([name, ...args].join(" "))
  if (name === "socket") {
    socketAtPublication = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Manifest
  }
  return ""
}

const run = (tag = "v2-dev", dryRun = false) =>
  publish({ root, tag, dryRun, npm, log: () => undefined })

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "glyria-publish-"))
  calls = []
  published = new Set()
  write("bot", { dependencies: { "@glyria/rest": version, "@glyria/socket": version } })
  write("rest", { dependencies: { "@glyria/socket": version } })
  write("socket")
  write("internal", { private: true })
  for (const target of targets) {
    write(target.name)
    const binary = binaryPath(root, target)
    mkdirSync(dirname(binary))
    writeFileSync(binary, `code ${version} code`)
  }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe("publish", () => {
  it("publishes the dependencies first, with the dist-tag", async () => {
    published.add("rest")
    await run()
    const natives = targets.map(({ name }) => name)
    expect(calls.map((call) => call.split(" ")[0])).toEqual([...natives, "socket", "bot"])
    expect(calls[0]).toBe(`${natives[0]} --access public --tag v2-dev`)
  })

  it("adds the executables to @glyria/socket only for the publication", async () => {
    const file = join(root, "packages/socket/package.json")
    const before = readFileSync(file, "utf8")
    await run()
    expect(socketAtPublication?.optionalDependencies).toEqual(
      Object.fromEntries(targets.map(({ name }) => [`@glyria/${name}`, version])),
    )
    expect(readFileSync(file, "utf8")).toBe(before)
  })

  it("passes --dry-run to npm", async () => {
    await run("v2-dev", true)
    expect(calls.every((call) => call.endsWith("--dry-run"))).toBe(true)
  })

  it.each([
    ["a version differs", () => write("rest", { version: "2.0.0" }), "rest is version 2.0.0"],
    [
      "a dependency has another version",
      () => write("rest", { dependencies: { "@glyria/socket": "1.0.0" } }),
      "depends on @glyria/socket 1.0.0",
    ],
    ["a binary is missing", () => rmSync(binaryPath(root, targets[0]!)), "is missing"],
    [
      "a binary is from another version",
      () => writeFileSync(binaryPath(root, targets[0]!), "old"),
      "was not built as",
    ],
    ["a package is not compiled", () => write("rest", { files: ["dist"] }), "is not compiled"],
  ])("publishes nothing when %s", async (_, change, message) => {
    change()
    await expect(run()).rejects.toThrow(message)
    expect(calls).toEqual([])
  })

  it("keeps pre-releases away from latest", async () => {
    await expect(run("latest")).rejects.toThrow("pre-release")
  })

  it("stops when npm cannot be reached", async () => {
    const offline: Npm = async () => {
      throw Object.assign(new Error("offline"), { stderr: "npm error code ENOTFOUND" })
    }
    await expect(publish({ root, tag: "v2-dev", dryRun: false, npm: offline })).rejects.toThrow(
      "offline",
    )
  })
})
