import type { APIRole, APIUser } from "discord-api-types/v10"
import { memberCacheId } from "@glyria/core"
import { SlowCache } from "@glyria/testing"
import { describe, expect, it } from "vitest"

const role = (id: string) => ({ id, name: `role ${id}` }) as APIRole

describe("SlowCache", () => {
  it("returns copies, so that a change never reaches the cache", async () => {
    const cache = new SlowCache(1)
    const user = { id: "1", username: "before" } as APIUser
    await cache.set("user", "1", user)
    user.username = "after"
    const read = await cache.get("user", "1")
    expect(read?.username).toBe("before")
    if (read) read.username = "after"
    expect((await cache.get("user", "1"))?.username).toBe("before")
    expect(await cache.get("message", "1")).toBeUndefined()
  })

  it("lists and removes the objects of one guild", async () => {
    const cache = new SlowCache(1)
    await cache.set("role", "10", role("10"), "1")
    await cache.set("role", "20", role("20"), "2")
    await cache.set("user", "5", { id: "5" } as APIUser)
    expect(await cache.list("role")).toHaveLength(2)
    expect(await cache.list("role", "1")).toEqual([role("10")])
    await cache.deleteGuild("1")
    expect(await cache.list("role")).toEqual([role("20")])
    expect(await cache.list("user")).toHaveLength(1)
    await cache.delete("role", "20")
    expect(await cache.get("role", "20")).toBeUndefined()
  })

  it("separates the members of a user in two guilds", () => {
    expect(memberCacheId("1", "5")).not.toBe(memberCacheId("2", "5"))
  })
})
