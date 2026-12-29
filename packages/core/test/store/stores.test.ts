import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FileStore, MemoryStore } from "@glyria/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ExpiringMap } from "../../src/store/expiringMap.js"

let folder: string
let path: string

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  folder = mkdtempSync(join(tmpdir(), "glyria-store-"))
  path = join(folder, "data", "store.jsonl")
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true })
})

describe.each([
  ["MemoryStore", () => new MemoryStore()],
  ["FileStore", () => new FileStore(path)],
])("%s", (_name, create) => {
  it("reads, replaces and deletes copies of values", async () => {
    const store = create()
    const value = { count: 1 }
    await store.set("a", value)
    value.count = 2
    expect(await store.get("a")).toEqual({ count: 1 })
    await store.set("a", null)
    expect(await store.get("a")).toBeNull()
    expect(await store.delete("a")).toBe(true)
    expect(await store.delete("a")).toBe(false)
    expect(await store.get("a")).toBeUndefined()
  })

  it("forgets a value after its ttl, which a new value replaces", async () => {
    const store = create()
    await store.set("a", 1, { ttl: 1000 })
    await store.set("b", 1, { ttl: 1000 })
    await store.set("b", 2)
    vi.setSystemTime(Date.now() + 1000)
    expect(await store.get("a")).toBeUndefined()
    expect(await store.get("b")).toBe(2)
    expect(await store.keys("")).toEqual(["b"])
    expect(await store.setIfAbsent("a", 3)).toBe(true)
  })

  it("gives a key or a value to one caller only", async () => {
    const store = create()
    const writes = [store.setIfAbsent("a", 1), store.setIfAbsent("a", 2)]
    expect(await Promise.all(writes)).toEqual([true, false])
    expect(await Promise.all([store.take("a"), store.take("a")])).toEqual([1, undefined])
  })

  it("lists keys by prefix", async () => {
    const store = create()
    await store.set("cooldown:1", 1)
    await store.set("cooldown:2", 1)
    await store.set("session:1", 1)
    expect(await store.keys("cooldown:")).toEqual(["cooldown:1", "cooldown:2"])
  })

  it("explains what cannot be stored", async () => {
    const store = create()
    await expect(store.set("a", undefined)).rejects.toThrow("Use delete()")
    await expect(store.set("a", 1, { ttl: 0 })).rejects.toThrow("above 0")
    await expect(store.setIfAbsent("a", 1, { ttl: Number.NaN })).rejects.toThrow("above 0")
  })
})

describe("ExpiringMap", () => {
  it("does not grow with values that expired and are never read again", () => {
    const map = new ExpiringMap()
    for (let index = 0; index < 5_000; index++) {
      map.set(String(index), { json: "1", expiresAt: Date.now() + 100 })
      vi.setSystemTime(Date.now() + 1)
    }
    expect(map.size).toBeLessThan(400)
  })
})

describe("FileStore", () => {
  it("keeps values and expirations after a restart, without any call to close it", async () => {
    const store = new FileStore(path)
    await store.set("a", { text: "é\n" })
    await store.set("b", 1, { ttl: 1000 })
    await store.set("c", 1)
    await store.delete("c")
    const restarted = new FileStore(path)
    expect(await restarted.get("a")).toEqual({ text: "é\n" })
    expect(await restarted.keys("")).toEqual(["a", "b"])
    vi.setSystemTime(Date.now() + 1000)
    expect(await restarted.get("b")).toBeUndefined()
  })

  it("creates nothing before the first write, and hides the file from other users", async () => {
    const store = new FileStore(path)
    expect(await store.get("a")).toBeUndefined()
    expect(existsSync(path)).toBe(false)
    await store.set("a", 1)
    if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it("survives a crash in the middle of a write", async () => {
    const warning = vi.spyOn(process, "emitWarning").mockImplementation(() => undefined)
    await new FileStore(path).set("a", 1)
    appendFileSync(path, '["b",{"unfin')
    const restarted = new FileStore(path)
    expect(await restarted.keys("")).toEqual(["a"])
    expect(warning).toHaveBeenCalledOnce()
    // The next line must not be added to the damaged one.
    await restarted.set("c", 1)
    expect(await new FileStore(path).keys("")).toEqual(["a", "c"])
    expect(warning).toHaveBeenCalledOnce()
  })

  it("rewrites a file full of outdated lines", async () => {
    const store = new FileStore(path)
    for (let index = 0; index < 2_500; index++) await store.set("a", index)
    expect(readFileSync(path, "utf8").split("\n").length).toBeLessThan(1_100)
    expect(existsSync(`${path}.tmp`)).toBe(false)
    expect(await new FileStore(path).get("a")).toBe(2_499)
  })

  it("never overwrites a file that is not a store", async () => {
    const other = join(folder, "package.json")
    writeFileSync(other, '{"name":"bot"}')
    await expect(new FileStore(other).set("a", 1)).rejects.toThrow("is not a store")
    expect(readFileSync(other, "utf8")).toBe('{"name":"bot"}')
  })
})
