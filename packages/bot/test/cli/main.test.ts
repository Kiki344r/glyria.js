import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { main } from "../../src/cli/main.js"
import { version } from "../../src/cli/version.js"
import { captureOutput } from "./captureOutput.js"

let printed: () => string
beforeEach(() => void (printed = captureOutput()))
afterEach(() => vi.restoreAllMocks())

describe("glyria", () => {
  it("shows its version", async () => {
    expect(await main(["--version"])).toBe(0)
    expect(printed()).toBe(`${version}\n`)
  })

  it.each([[], ["--help"], ["-h"], ["help"]])("shows its help (%s)", async (...args) => {
    expect(await main(args)).toBe(0)
    for (const name of ["init", "dev", "deploy", "build", "start"]) {
      expect(printed()).toContain(`  ${name} `)
    }
  })

  it.each([
    ["deploy", "--help"],
    ["deploy", "--dry-run", "-h"],
    ["help", "deploy"],
  ])("shows the help of a command (%s %s)", async (...args) => {
    expect(await main(args)).toBe(0)
    expect(printed()).toContain("Usage  glyria deploy [flags]")
    expect(printed()).toContain("--guild <id>")
  })

  it.each([
    [["depoly"], "Unknown command `depoly`. Did you mean `deploy`?"],
    [["xyz"], "Unknown command `xyz`.\n"],
    [["--verson"], "Unknown flag `--verson`."],
    [["deploy", "--dryrun"], "Unknown flag `--dryrun`. Did you mean `--dry-run`?"],
    [["deploy", "--guild"], "`--guild` needs a value: `--guild <id>`."],
    [["deploy", "--dry-run=yes"], "`--dry-run` does not take a value."],
    [["deploy", "now"], "`glyria deploy` does not expect `now`."],
    [["deploy", "--guild", "my-server"], '"my-server" is not a server ID.'],
  ])("explains a mistake: %s", async (args, message) => {
    expect(await main(args)).toBe(1)
    expect(printed()).toContain(message)
  })
})
