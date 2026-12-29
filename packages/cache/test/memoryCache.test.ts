import { describe, expect, it } from "vitest"
import type { CacheEntries } from "@glyria/core"
import { MemoryCache } from "../src/index.js"

const message = (id: string): CacheEntries["message"] => ({ id }) as CacheEntries["message"]
const channel = (id: string): CacheEntries["channel"] => ({ id }) as CacheEntries["channel"]

const ids = (values: { id: string }[]): string[] => values.map(({ id }) => id)

describe("MemoryCache", () => {
  it("keeps the objects given to it, without copying them", async () => {
    const cache = new MemoryCache()
    const value = channel("1")
    await cache.set("channel", "1", value, "a")

    expect(await cache.get("channel", "1")).toBe(value)
    expect((await cache.list("channel", "a"))[0]).toBe(value)
    expect(await cache.get("role", "1")).toBeUndefined()

    await cache.delete("channel", "1")
    expect(await cache.get("channel", "1")).toBeUndefined()
    expect(await cache.list("channel", "a")).toEqual([])
    expect(await cache.list("channel")).toEqual([])
  })

  it("lists a kind by guild, or all of it", async () => {
    const cache = new MemoryCache()
    await cache.set("channel", "1", channel("1"), "a")
    await cache.set("channel", "2", channel("2"), "b")
    await cache.set("channel", "3", channel("3"))

    expect(ids(await cache.list("channel", "a"))).toEqual(["1"])
    expect(ids(await cache.list("channel"))).toEqual(["1", "2", "3"])
    expect(await cache.list("channel", "unknown")).toEqual([])
  })

  it("follows an object replaced in another guild, or without one", async () => {
    const cache = new MemoryCache()
    await cache.set("channel", "1", channel("1"), "a")
    await cache.set("channel", "1", channel("1"), "b")

    expect(await cache.list("channel", "a")).toEqual([])
    expect(ids(await cache.list("channel", "b"))).toEqual(["1"])

    await cache.set("channel", "1", channel("1"))
    expect(await cache.list("channel", "b")).toEqual([])
    await cache.deleteGuild("b")
    expect(ids(await cache.list("channel"))).toEqual(["1"])
  })

  it("removes a guild and everything in it", async () => {
    const cache = new MemoryCache()
    // The guild itself is removed even when set without its guild ID.
    await cache.set("guild", "a", { id: "a" } as CacheEntries["guild"])
    await cache.set("channel", "1", channel("1"), "a")
    await cache.set("channel", "2", channel("2"), "a")
    await cache.set("message", "3", message("3"), "a")
    await cache.set("channel", "4", channel("4"), "b")

    await cache.deleteGuild("a")

    expect(await cache.get("guild", "a")).toBeUndefined()
    expect(await cache.get("message", "3")).toBeUndefined()
    expect(await cache.list("channel", "a")).toEqual([])
    expect(ids(await cache.list("channel"))).toEqual(["4"])

    await cache.set("channel", "1", channel("1"), "a")
    expect(ids(await cache.list("channel", "a"))).toEqual(["1"])
  })

  it("evicts the object added first", async () => {
    const cache = new MemoryCache({ limits: { message: 3 } })
    for (const id of ["1", "2", "3"]) await cache.set("message", id, message(id), "a")
    // A replaced object keeps its age.
    await cache.set("message", "1", message("1"), "a")
    await cache.set("message", "4", message("4"), "a")

    expect(ids(await cache.list("message"))).toEqual(["2", "3", "4"])
    expect(ids(await cache.list("message", "a"))).toEqual(["2", "3", "4"])
  })

  it("keeps the order after objects are removed from any position", async () => {
    const cache = new MemoryCache({ limits: { message: 3 } })
    const add = (id: string) => cache.set("message", id, message(id), "a")
    const stored = async () => ids(await cache.list("message"))

    for (const id of ["1", "2", "3"]) await add(id)
    await cache.delete("message", "2")
    await cache.delete("message", "3")
    for (const id of ["4", "5", "6"]) await add(id)
    expect(await stored()).toEqual(["4", "5", "6"])

    await cache.delete("message", "4")
    await add("7")
    await add("8")
    expect(await stored()).toEqual(["6", "7", "8"])

    await cache.deleteGuild("a")
    for (const id of ["9", "10", "11", "12"]) await add(id)
    expect(await stored()).toEqual(["10", "11", "12"])
  })

  it.each([
    ["message", 1000],
    ["user", 10_000],
    ["member", 10_000],
    ["role", 10_050],
  ] as const)("keeps the last objects of kind %s: %i", async (kind, kept) => {
    const cache = new MemoryCache()
    for (let id = 0; id < 10_050; id++) await cache.set(kind, `${id}`, {} as never)
    expect(await cache.list(kind)).toHaveLength(kept)
  })

  it("keeps nothing of a kind limited to 0", async () => {
    const cache = new MemoryCache({ limits: { message: 0 } })
    await cache.set("message", "1", message("1"), "a")

    expect(cache.kinds).toEqual(["guild", "channel", "role", "member", "user"])
    expect(await cache.get("message", "1")).toBeUndefined()
    expect(await cache.list("message", "a")).toEqual([])
    await cache.delete("message", "1")
  })

  it.each([-1, 1.5, Number.NaN])("refuses a limit of %s", (limit) => {
    expect(() => new MemoryCache({ limits: { message: limit } })).toThrow(/limits\.message/)
  })
})
