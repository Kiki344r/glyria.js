import { describe, expect, it } from "vitest"
import { explainError } from "../../src/loader/explainError.js"

const missing = (message: string): Error =>
  Object.assign(new Error(message), { code: "ERR_MODULE_NOT_FOUND" })

// The other errors come from real files in loadProject.test.ts. Vitest replaces the ones of Node.js.
describe("explainError", () => {
  it("explains a missing file of a build", () => {
    const error = missing("Cannot find module '/bot/dist/src/x.js' imported from /bot/dist/a.js")
    expect(explainError(error, "/bot")).toBe(
      "Cannot find `dist/src/x.js`. Check the path of the import.",
    )
  })

  it("explains a missing package", () => {
    const error = missing("Cannot find package 'pg' imported from /bot/dist/a.js")
    expect(explainError(error, "/bot")).toContain("Cannot find `pg`. Install the package.")
  })

  it("accepts anything that is thrown", () => {
    expect(explainError("no", "/bot")).toBe("It threw no while loading.")
  })
})
