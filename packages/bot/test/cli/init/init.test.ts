import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { init } from "../../../src/cli/init/init.js"
import { captureOutput } from "../captureOutput.js"

let root: string
let printed: () => string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "glyria-init-"))
  printed = captureOutput()
  vi.stubEnv("npm_config_user_agent", "npm/11.0.0 node/v24.0.0")
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

const read = (path: string): string => readFileSync(join(root, path), "utf8")
const write = (path: string, content: string): void => writeFileSync(join(root, path), content)

describe("glyria init", () => {
  it("creates a project in a new folder", async () => {
    await init(join(root, "My Bot"))
    const manifest = JSON.parse(read("My Bot/package.json")) as Record<string, unknown>
    expect(manifest).toMatchObject({
      name: "my-bot",
      type: "module",
      scripts: { dev: "glyria dev", build: "glyria build" },
    })
    expect(read("My Bot/.gitignore").split("\n")).toEqual(
      expect.arrayContaining([".env", ".glyria/", "dist/", "node_modules/"]),
    )
    expect(read("My Bot/.env")).toContain("TOKEN=\n")
    expect(read("My Bot/.env.example")).toBe(read("My Bot/.env"))
    expect(read("My Bot/src/commands/ping.ts")).toContain("new GlyriaCommand()")
    expect(existsSync(join(root, "My Bot/_env"))).toBe(false)
    expect(printed()).toContain("npm install")
  })

  it("completes what npm, GitHub and the developer already created", async () => {
    write(
      "package.json",
      '{ "name": "x", "type": "commonjs", "scripts": { "dev": "mine" }, "dependencies": { "@glyria/bot": "1.0.0" } }',
    )
    write(".gitignore", "/dist\nlogs")
    write(".env", "TOKEN=secret")
    mkdirSync(join(root, ".git"))
    vi.spyOn(process, "cwd").mockReturnValue(root)
    await init()
    expect(JSON.parse(read("package.json"))).toMatchObject({
      name: "x",
      type: "module",
      scripts: { dev: "mine", start: "glyria start" },
      dependencies: { "@glyria/bot": "1.0.0" },
    })
    expect(read(".gitignore")).toBe("/dist\nlogs\nnode_modules/\n.glyria/\n.env\n")
    expect(read(".env")).toBe("TOKEN=secret")
    expect(printed()).not.toContain("cd ")
  })

  it("writes nothing when a file would be overwritten", async () => {
    write("tsconfig.json", "{}")
    await expect(init(root)).rejects.toThrow("nothing was created:\ntsconfig.json")
    expect(existsSync(join(root, "package.json"))).toBe(false)
  })

  it("explains an invalid package.json", async () => {
    write("package.json", "{")
    await expect(init(root)).rejects.toThrow("package.json is not valid JSON")
    expect(existsSync(join(root, "src"))).toBe(false)
  })
})
