import { RestError } from "@glyria/core"
import { FakeRest } from "@glyria/testing"
import { describe, expect, it } from "vitest"

describe("FakeRest", () => {
  it("answers a route with its parameters and records the request", async () => {
    const rest = new FakeRest().on("PATCH", "/channels/:id", (request, { id }) => ({
      id,
      body: request.body,
    }))
    const request = { method: "PATCH", path: "/channels/1", body: { name: "a", topic: undefined } }
    expect(await rest.request({ ...request, method: "PATCH" })).toStrictEqual({
      id: "1",
      body: { name: "a" },
    })
    expect(rest.requests).toHaveLength(1)
  })

  it("uses the last matching route", async () => {
    const rest = new FakeRest()
      .on("GET", "/users/:id", () => "any")
      .on("GET", "/users/@me", () => "me")
    expect(await rest.request({ method: "GET", path: "/users/@me" })).toBe("me")
    expect(await rest.request({ method: "GET", path: "/users/1" })).toBe("any")
  })

  it("returns nothing or bytes like the real API", async () => {
    const bytes = new Uint8Array([1, 2])
    const rest = new FakeRest().on("DELETE", "/a", () => undefined).on("GET", "/b", () => bytes)
    expect(await rest.request({ method: "DELETE", path: "/a" })).toBeUndefined()
    expect(await rest.request({ method: "GET", path: "/b" })).toBe(bytes)
  })

  it("passes refusals on, and says how to answer an unknown route", async () => {
    const refusal = new RestError({ method: "GET", path: "/users/1", status: 404 })
    const rest = new FakeRest().on("GET", "/users/1", () => {
      throw refusal
    })
    await expect(rest.request({ method: "GET", path: "/users/1" })).rejects.toBe(refusal)
    await expect(rest.request({ method: "POST", path: "/x" })).rejects.toThrow(
      'rest.on("POST", "/x"',
    )
  })

  it("respects an aborted signal", async () => {
    const rest = new FakeRest().on("GET", "/a", () => 1)
    const signal = AbortSignal.abort()
    await expect(rest.request({ method: "GET", path: "/a", signal })).rejects.toThrow()
    expect(rest.requests).toEqual([])
  })
})
