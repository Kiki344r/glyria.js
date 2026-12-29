import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Manifest } from "../../../../scripts/packages.js"
import { setVersion } from "../../../../scripts/versioning.js"

let root: string

const write = (name: string, manifest: Partial<Manifest> = {}): void => {
  const folder = join(root, "packages", name)
  mkdirSync(folder, { recursive: true })
  const content = { name: `@glyria/${name}`, version: "2.0.0-dev.9", ...manifest }
  writeFileSync(join(folder, "package.json"), JSON.stringify(content))
}

const read = (name: string): Manifest =>
  JSON.parse(readFileSync(join(root, "packages", name, "package.json"), "utf8")) as Manifest

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "glyria-version-"))
  write("core", { dependencies: { "discord-api-types": "^0.38.0" } })
  write("bot", {
    dependencies: { "@glyria/core": "2.0.0-dev.9" },
    peerDependencies: { "@glyria/native-linux-x64": "^2.0.0-dev.9" },
  })
  write("native-linux-x64", { os: ["linux"] })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe("setVersion", () => {
  it("sets one version everywhere, including between the packages", () => {
    expect(setVersion(root, "2.1.0")).toBe("2.1.0")
    expect(read("core")).toMatchObject({
      version: "2.1.0",
      dependencies: { "discord-api-types": "^0.38.0" },
    })
    expect(read("bot")).toMatchObject({
      version: "2.1.0",
      dependencies: { "@glyria/core": "2.1.0" },
      peerDependencies: { "@glyria/native-linux-x64": "^2.1.0" },
    })
    expect(read("native-linux-x64")).toMatchObject({ version: "2.1.0", os: ["linux"] })
  })

  it.each([
    ["2.0.0-dev.9", "2.0.0-dev.10"],
    ["2.0.0", "2.0.1-dev.0"],
  ])("follows %s with %s", (current, next) => {
    setVersion(root, current)
    expect(setVersion(root, "prerelease")).toBe(next)
  })

  it("changes nothing when the version cannot be told", () => {
    write("core", { version: "1.0.0" })
    expect(() => setVersion(root, "prerelease")).toThrow("different versions")
    expect(() => setVersion(root, "v2")).toThrow("is not a version")
    expect(read("bot").version).toBe("2.0.0-dev.9")
  })
})
