import type { Cache } from "@glyria/core"
import { FakeGateway, fakeCommandInteraction, fakeGuildMessage, SlowCache } from "@glyria/testing"
import { describe, expect, it, vi } from "vitest"
import { connectBot, createBot } from "../connect.js"

describe("EventDispatcher", () => {
  it("keeps the order of a shard with a slow cache, without blocking other shards", async () => {
    const cache = new SlowCache(5, { kinds: ["message"] })
    const intents = ["GuildMessages", "GuildMessageTyping"] as const
    const { client, gateway } = await connectBot({ cache, intents }, { shardCount: 2 })
    const seen: string[] = []
    client.on("messageCreate", ({ message, shardId }) => seen.push(`${shardId}: ${message.id}`))
    client.on("typingStart", ({ shardId }) => seen.push(`${shardId}: typing`))
    void gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "1" }))
    void gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "2" }))
    // Needs no cache, but still comes after the messages of its shard.
    void gateway.emit("TYPING_START", { channel_id: "2", user_id: "4", timestamp: 10 })
    await gateway.emit("TYPING_START", { channel_id: "2", user_id: "4", timestamp: 10 }, 1)
    expect(seen).toEqual(["1: typing"])
    await client.destroy()
    expect(seen).toEqual(["1: typing", "0: 1", "0: 2", "0: typing"])
  })

  it("gives listeners a cache that already contains the event", async () => {
    const { client, gateway } = await connectBot({ cache: new SlowCache(1) })
    const contents: (string | undefined)[] = []
    client.on("messageCreate", async ({ message }) => {
      const cached = await message.channel.messages.cache.get(message.id)
      contents.push(cached?.content)
    })
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    await vi.waitFor(() => expect(contents).toEqual(["Hello"]))
  })

  it("does not wait for a slow listener", async () => {
    const { client, gateway } = await connectBot({ cache: new SlowCache(1) })
    const seen: string[] = []
    client.on("messageCreate", async ({ message }) => {
      seen.push(message.id)
      await new Promise(() => undefined)
    })
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "1" }))
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "2" }))
    await vi.waitFor(() => expect(seen).toEqual(["1", "2"]))
  })

  it("handles an interaction at once, even with a slow cache", async () => {
    const { client, gateway } = await connectBot({ cache: new SlowCache(5) })
    const seen: string[] = []
    client.on("messageCreate", () => seen.push("message"))
    client.on("interactionCreate", ({ interaction }) => seen.push(interaction.id))
    void gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    const interaction = fakeCommandInteraction("ping")
    await gateway.emit("INTERACTION_CREATE", interaction)
    expect(seen).toEqual([interaction.id])
    await client.destroy()
    expect(seen).toEqual([interaction.id, "message"])
  })

  it("sends the event even if the cache fails", async () => {
    const cache = new SlowCache(1)
    vi.spyOn(cache, "set").mockRejectedValue(new Error("Cache down"))
    const { client, gateway } = await connectBot({ cache })
    const errors = vi.fn()
    const messages = vi.fn()
    client.on("error", errors)
    client.on("messageCreate", messages)
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    await vi.waitFor(() => expect(messages).toHaveBeenCalledOnce())
    expect(errors.mock.calls).toEqual([
      [expect.objectContaining({ source: "cache", event: "messageCreate", shardId: 0 })],
    ])
  })

  it("does not touch a cache that keeps nothing about the event", async () => {
    const cache = new SlowCache(1, { kinds: ["role"] })
    const calls = [vi.spyOn(cache, "get"), vi.spyOn(cache, "set")]
    const { client, gateway } = await connectBot({ cache })
    const messages = vi.fn()
    client.on("messageCreate", messages)
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    expect(messages).toHaveBeenCalledOnce()
    for (const call of calls) expect(call).not.toHaveBeenCalled()
  })

  it("reads the previous state only for a listener", async () => {
    const cache: Cache = new SlowCache(0)
    const { client, gateway } = await connectBot({ cache })
    const get = vi.spyOn(cache, "get")
    await gateway.emit("MESSAGE_UPDATE", fakeGuildMessage())
    await client.detach()
    expect(get).not.toHaveBeenCalled()
  })

  it("ignores the events of a gateway it left", async () => {
    const { client, gateway } = createBot()
    const connect = vi.spyOn(FakeGateway.prototype, "connect")
    await client.login()
    const handlers = connect.mock.calls[0]?.[1]
    const listener = vi.fn()
    client.on("raw", listener)
    await client.detach()
    handlers?.event({ shardId: 0, name: "MESSAGE_CREATE", data: fakeGuildMessage() })
    expect(listener).not.toHaveBeenCalled()
    expect(gateway.online).toBe(true)
    connect.mockRestore()
  })
})
