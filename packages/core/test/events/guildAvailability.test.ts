import { GlyriaClient } from "@glyria/core"
import { fakeGuild, fakeIds } from "@glyria/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { TestBot } from "../connect.js"
import { connectBot, createBot } from "../connect.js"

const joinedAt = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString()

describe("guildCreate and guildDelete", () => {
  let seen: string[]

  const watch = (client: GlyriaClient) => {
    client.on("guildCreate", ({ guild, joined }) => seen.push(`${guild.id} joined=${joined}`))
    client.on("guildDelete", ({ guildId, left }) => seen.push(`${guildId} left=${left}`))
  }

  const start = async (): Promise<TestBot> => {
    const bot = createBot({}, { guildIds: [fakeIds.guild] })
    watch(bot.client)
    await bot.client.login()
    return bot
  }

  beforeEach(() => {
    seen = []
    vi.useFakeTimers({ toFake: ["Date"] })
  })
  afterEach(() => void vi.useRealTimers())

  it("tells a guild loaded at startup from a guild joined later", async () => {
    const { gateway } = await start()
    // Joined one second before the bot started: still listed by READY, so not new.
    await gateway.emit("GUILD_CREATE", fakeGuild({ joined_at: joinedAt(1) }))
    await gateway.emit("GUILD_CREATE", fakeGuild({ id: "1", joined_at: joinedAt(0) }))
    expect(seen).toEqual([`${fakeIds.guild} joined=false`, "1 joined=true"])
  })

  it("tells an outage from a removal", async () => {
    const { gateway } = await start()
    await gateway.emit("GUILD_CREATE", fakeGuild())
    await gateway.emit("GUILD_DELETE", { id: fakeIds.guild, unavailable: true })
    await gateway.emit("GUILD_CREATE", fakeGuild())
    await gateway.emit("GUILD_DELETE", { id: fakeIds.guild })
    await gateway.emit("GUILD_CREATE", fakeGuild())
    expect(seen.slice(1)).toEqual([
      `${fakeIds.guild} left=false`,
      `${fakeIds.guild} joined=false`,
      `${fakeIds.guild} left=true`,
      `${fakeIds.guild} joined=true`,
    ])
  })

  it("waits for a guild joined during an outage", async () => {
    const { gateway } = await start()
    await gateway.emit("GUILD_CREATE", { id: "1", unavailable: true })
    expect(seen).toEqual([])
    await gateway.emit("GUILD_CREATE", fakeGuild({ id: "1", joined_at: joinedAt(600) }))
    expect(seen).toEqual(["1 joined=true"])
  })

  it("uses the date of arrival after a restart without READY", async () => {
    const { client, gateway, rest } = await connectBot()
    await client.detach()
    await gateway.emit("GUILD_CREATE", fakeGuild({ id: "1", joined_at: joinedAt(5) }))
    await gateway.emit("GUILD_CREATE", fakeGuild({ id: "2", joined_at: joinedAt(86_400) }))
    const restarted = new GlyriaClient({ token: "token", intents: ["Guilds"], gateway, rest })
    watch(restarted)
    await restarted.login()
    await gateway.emit("GUILD_DELETE", { id: "1", unavailable: true })
    await gateway.emit("GUILD_CREATE", fakeGuild({ id: "1", joined_at: joinedAt(5) }))
    expect(seen).toEqual(["1 joined=true", "2 joined=false", "1 left=false", "1 joined=false"])
  })
})
