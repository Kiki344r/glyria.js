import { RestError } from "@glyria/core"
import { describe, expect, it } from "vitest"

describe("RestError", () => {
  it("lists every refused field", () => {
    const error = new RestError({
      method: "POST",
      path: "/channels/1/messages",
      status: 400,
      body: {
        code: 50035,
        message: "Invalid Form Body",
        errors: {
          _errors: [{ code: "WHOLE", message: "Nothing to send" }],
          embeds: { 0: { title: { _errors: [{ code: "MAX", message: "Too long" }] } } },
        },
      },
    })
    expect(error.fields).toEqual([
      { field: "", code: "WHOLE", message: "Nothing to send" },
      { field: "embeds.0.title", code: "MAX", message: "Too long" },
    ])
    expect(error.message).toBe(
      "POST /channels/1/messages failed: Invalid Form Body (400, code 50035)\n- body: Nothing to send\n- embeds.0.title: Too long",
    )
  })

  it.each(["not json", undefined, null])("accepts a body without details: %s", (body) => {
    const error = new RestError({ method: "GET", path: "/users/1", status: 502, body })
    expect(error.message).toBe("GET /users/1 failed: No details from Discord (502)")
    expect(error).toMatchObject({ code: undefined, fields: [] })
  })

  it.each([
    ["/webhooks/1/secret/messages/@original", "/webhooks/1/[token]/messages/@original"],
    ["/webhooks/1/secret?wait=true", "/webhooks/1/[token]?wait=true"],
    ["/interactions/1/secret/callback", "/interactions/1/[token]/callback"],
    ["/webhooks/1", "/webhooks/1"],
  ])("hides the token of %s", (path, expected) => {
    const error = new RestError({ method: "POST", path, status: 404 })
    expect(error.path).toBe(expected)
    expect(error.message).not.toContain("secret")
  })
})
