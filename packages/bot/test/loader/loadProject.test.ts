import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { loadCommands, loadProject } from "../../src/loader/loadProject.js"
import { ProjectError } from "../../src/loader/problems.js"

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "glyria-loader-"))
  write("package.json", '{ "type": "module" }')
  write("glyria.config.ts", "export default { intents: ['Guilds' as const] }")
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const write = (path: string, content: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}
const command = (name: string): string =>
  `export default { kind: "command", toJSON: () => ({ name: "${name}" }), toRoutes: () => [] }`
const component = (id: string): string =>
  `export default { kind: "component", toRoute: () => ({ name: "button ${id}", type: "button", pattern: { shape: "${id.replace(/:\w+/, ":")}" } }) }`

/** Problems of the project, as `files: message`. */
const problems = async (files: "sources" | "build" = "sources"): Promise<string[]> => {
  const error: unknown = await loadProject(root, files).catch((reason: unknown) => reason)
  if (!(error instanceof ProjectError)) throw new Error("No problem found", { cause: error })
  return error.problems.map((problem) => `${problem.files.join(", ")}: ${problem.message}`)
}

describe("loadProject", () => {
  it("loads the configuration and the nested files of each folder", async () => {
    write("src/text.ts", "export const text = (name: string): string => `${name}!`")
    write("src/commands/ping.ts", command("ping"))
    write("src/commands/admin/ban.ts", `import { text } from "../../text.js"\n${command("ban")}`)
    write("src/commands/ping.test.ts", "throw new Error()")
    write("src/events/ready.ts", 'export default { kind: "event", toListener: () => () => {} }')
    write("src/components/open.ts", component("open"))
    const { config, handlers } = await loadProject(root, "sources")
    expect(config.intents).toEqual(["Guilds"])
    expect(handlers.map(({ kind }) => kind)).toEqual(["command", "command", "event", "component"])
  })

  it("loads a build the same way", async () => {
    write("dist/glyria.config.js", "export default {}")
    write("dist/src/commands/ping.js", command("ping"))
    write("dist/src/commands/ping.js.map", "{}")
    expect((await loadProject(root, "build")).handlers).toHaveLength(1)
    write("dist/src/commands/again.js", command("ping"))
    expect(await problems("build")).toEqual([
      "dist/src/commands/again.js, dist/src/commands/ping.js: They define the command /ping more than once. Rename one of them, or delete it.",
    ])
  })

  it("reports components that would receive the same clicks, and incomplete definitions", async () => {
    write("src/components/a.ts", component("ticket/:id"))
    write("src/components/b.ts", component("ticket/:number"))
    const incomplete =
      'export default { kind: "event", toListener() { throw new TypeError("No name.") } }'
    write("src/events/c.ts", incomplete)
    write("src/events/d.ts", incomplete)
    expect(await problems()).toEqual([
      "src/events/c.ts, src/events/d.ts: No name.",
      "src/components/a.ts, src/components/b.ts: They define the component `button ticket/:id` more than once. Rename one of them, or delete it.",
    ])
  })

  it("loads only the commands for a deployment", async () => {
    write("src/commands/ping.ts", command("ping"))
    write("src/events/ready.ts", "throw new Error()")
    expect(await loadCommands(root, "sources")).toHaveLength(1)
  })

  it("reports every problem with its file", async () => {
    write("glyria.config.ts", "export default { intent: [] }")
    write("src/commands/a-empty.ts", "export const name = 1")
    write("src/commands/b-other.ts", "export default 1")
    write("src/commands/c-event.ts", 'export default { kind: "event" }')
    write("src/commands/d.js", "")
    write("src/commands/e-syntax.ts", "export default {\n  a: ( ,\n}")
    write("src/commands/f-throws.ts", '\nthrow new TypeError("No name")')
    write("src/commands/g-import.ts", 'import "../nothing.js"\nexport default 1')
    write("src/commands/h-alias.ts", 'import "@/nothing.js"\nexport default 1')
    expect(await problems()).toEqual([
      expect.stringContaining(
        "glyria.config.ts: Unknown field `intent`. Did you mean `intents`?\nKnown fields:",
      ),
      "src/commands/d.js: Only .ts files are loaded. Rename it, or move it out of this folder.",
      "src/commands/a-empty.ts: It has no default export. Add `export default new GlyriaCommand()`, or move the file out of src/commands.",
      "src/commands/b-other.ts: Its default export is not a command. Write `export default new GlyriaCommand()`, or move the file out of src/commands.",
      "src/commands/c-event.ts: It exports an event. Move the file to src/events.",
      "src/commands/e-syntax.ts: Syntax error at src/commands/e-syntax.ts:2:7: Unexpected token",
      "src/commands/f-throws.ts: TypeError: No name\nat src/commands/f-throws.ts:2:7",
      "src/commands/g-import.ts: Cannot find `../nothing.js`. Check the path of the import.",
      "src/commands/h-alias.ts: Cannot find `@/nothing.js`. Install the package. Path aliases of tsconfig.json do not work: import your own files with a relative path.",
    ])
  })

  it("reports a broken shared file once", async () => {
    write("src/shared.ts", "const x = (")
    for (const name of ["a", "b"]) {
      write(`src/commands/${name}.ts`, `import "../shared.js"\n${command(name)}`)
    }
    expect(await problems()).toEqual([
      expect.stringMatching(
        /^src\/commands\/a.ts, src\/commands\/b.ts: Syntax error at src\/shared/,
      ),
    ])
  })

  it("explains the errors of a build", async () => {
    write("dist/glyria.config.js", "export default 1")
    write("dist/src/commands/c.js", 'throw new Error("No")')
    expect(await problems("build")).toEqual([
      "dist/glyria.config.js: Its default export is not a configuration. Write `export default defineGlyriaConfig({ intents: [] })`.",
      "dist/src/commands/c.js: Error: No\nat dist/src/commands/c.js:1:7",
    ])
  })

  it("explains what is missing around the bot", async () => {
    await expect(loadProject(root, "build")).rejects.toThrow("Run `glyria build` first.")
    write("package.json", "{}")
    await expect(loadProject(root, "sources")).rejects.toThrow('Add `"type": "module"`')
    rmSync(join(root, "glyria.config.ts"))
    await expect(loadProject(root, "sources")).rejects.toThrow("There is no glyria.config.ts in")
  })
})
