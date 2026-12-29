import { GatewayDispatchEvents } from "discord-api-types/v10"
import { fakeGuildMessage, fakeIds, fakeMember, fakeTextChannel, fakeThread } from "@glyria/testing"
import { describe, expect, it, vi } from "vitest"
import { eventsByDispatch, eventsByName } from "../../src/events/eventDefinitions.js"
import { connectBot } from "../connect.js"

describe("events", () => {
  it("covers every event of Discord under a unique name", () => {
    expect([...eventsByDispatch.keys()].sort()).toEqual(Object.values(GatewayDispatchEvents).sort())
    expect(eventsByName.size).toBe(eventsByDispatch.size)
    expect(eventsByDispatch.get("GUILD_AUDIT_LOG_ENTRY_CREATE")?.name).toBe(
      "guildAuditLogEntryCreate",
    )
    expect(eventsByDispatch.get("READY")?.name).toBe("shardReady")
  })

  it("gives the shard and readable fields", async () => {
    const { client, gateway } = await connectBot(
      { intents: ["GuildMessages", "GuildMessageTyping"] },
      { shardCount: 2 },
    )
    const listener = vi.fn()
    client.on("messageDelete", listener)
    client.on("rateLimited", listener)
    client.on("typingStart", listener)
    await gateway.emit("MESSAGE_DELETE", { id: "1", channel_id: "2" }, 1)
    await gateway.emit("RATE_LIMITED", { opcode: 8, retry_after: 1.5, meta: { guild_id: "3" } })
    await gateway.emit("TYPING_START", { channel_id: "2", user_id: "4", timestamp: 10 })
    expect(listener.mock.calls.map(([event]) => event as unknown)).toEqual([
      { shardId: 1, messageId: "1", channelId: "2", guildId: undefined, previous: undefined },
      { shardId: 0, opcode: 8, retryAfter: 1500, guildId: "3" },
      {
        shardId: 0,
        channelId: "2",
        guildId: undefined,
        userId: "4",
        member: undefined,
        startedAt: new Date(10_000),
      },
    ])
  })

  it("builds structures that can act", async () => {
    const { client, gateway, rest } = await connectBot()
    rest.on("PUT", "/guilds/:guild/members/:user/roles/:role", () => undefined)
    client.on("messageCreate", ({ message }) => message.member?.addRole(fakeIds.role, "Welcome"))
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    expect(rest.requests).toEqual([
      {
        method: "PUT",
        path: `/guilds/${fakeIds.guild}/members/${fakeIds.user}/roles/${fakeIds.role}`,
        reason: "Welcome",
      },
    ])
  })

  it("does not crash on data it cannot read", async () => {
    const { client, gateway } = await connectBot()
    const errors = vi.fn()
    const messages = vi.fn()
    client.on("error", errors)
    client.on("threadListSync", vi.fn())
    client.on("messageCreate", messages)
    await gateway.emit("THREAD_LIST_SYNC", { guild_id: "1" })
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ type: 999 as 0 }))
    expect(errors.mock.calls[0]?.[0]).toMatchObject({ source: "event", event: "threadListSync" })
    expect(messages).toHaveBeenCalledOnce()
  })

  it("sends channels, threads and members as structures", async () => {
    const { client, gateway } = await connectBot()
    const seen: string[] = []
    client.on("channelCreate", ({ channel }) => seen.push(channel.name))
    client.on("threadCreate", ({ thread, newlyCreated }) =>
      seen.push(`${thread.name} ${thread.parentId} ${newlyCreated}`),
    )
    client.on("guildMemberAdd", ({ member }) =>
      seen.push(`${member.displayName} ${member.guildId}`),
    )
    await gateway.emit("CHANNEL_CREATE", fakeTextChannel())
    await gateway.emit("THREAD_CREATE", { ...fakeThread(), newly_created: true })
    await gateway.emit("GUILD_MEMBER_ADD", { ...fakeMember({ nick: "Al" }), guild_id: "1" })
    expect(seen).toEqual(["general", `help ${fakeIds.channel} true`, "Al 1"])
  })
})
