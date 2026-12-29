import type { GlyriaClient } from "@glyria/core"
import { ChannelType, Permissions } from "@glyria/core"
import type { FakeRest } from "@glyria/testing"
import {
  fakeGuild,
  fakeIds,
  fakeMember,
  fakeMessage,
  fakeRole,
  fakeTextChannel,
  fakeThread,
  fakeUser,
  SlowCache,
} from "@glyria/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { connectBot } from "../connect.js"

describe("managers", () => {
  let client: GlyriaClient
  let rest: FakeRest
  /** Requests sent, without their body. */
  const calls = () => rest.requests.map(({ method, path }) => `${method} ${path}`)

  beforeEach(async () => {
    ;({ client, rest } = await connectBot())
  })
  afterEach(() => void vi.useRealTimers())

  it("never goes from the cache to the API, nor back", async () => {
    const cache = new SlowCache(0)
    ;({ client, rest } = await connectBot({ cache }))
    rest.on("GET", "/guilds/:id", ({ query }) => ({
      ...fakeGuild(),
      approximate_member_count: query?.["with_counts"] ? 42 : undefined,
      member_count: undefined,
    }))
    expect(await client.guilds.cache.get(fakeIds.guild)).toBeUndefined()
    expect(rest.requests).toEqual([])
    const guild = await client.guilds.fetch(fakeIds.guild)
    expect(guild.memberCount).toBe(42)
    expect(await cache.list("guild")).toEqual([])
  })

  it("has an empty cache without a cache module", async () => {
    expect(await client.users.cache.get("1")).toBeUndefined()
    expect(await client.guilds.cache.list()).toEqual([])
  })

  it("separates the objects of each guild and channel", async () => {
    const cache = new SlowCache(0)
    ;({ client, rest } = await connectBot({ cache }))
    await cache.set("channel", "1", fakeTextChannel({ id: "1", guild_id: "10" }), "10")
    await cache.set("message", "2", fakeMessage({ id: "2", channel_id: "1" }))
    expect(await client.guilds.ref("10").channels.cache.get("1")).toBeDefined()
    expect(await client.guilds.ref("11").channels.cache.get("1")).toBeUndefined()
    expect(await client.channels.ref("1").messages.cache.get("2")).toBeDefined()
    expect(await client.channels.ref("9").messages.cache.get("2")).toBeUndefined()
  })

  it("sends direct messages", async () => {
    rest
      .on("POST", "/users/@me/channels", () => ({ id: "7", type: ChannelType.DM, recipients: [] }))
      .on("POST", "/channels/:id/messages", () => fakeMessage())
    await client.users.send("5", "Hi")
    expect(rest.requests[0]?.body).toEqual({ recipient_id: "5" })
    expect(calls()[1]).toBe("POST /channels/7/messages")
  })

  it("moderates members", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 0 })
    const base = "/guilds/:guild/members/:user"
    rest
      .on("PATCH", base, () => fakeMember())
      .on("DELETE", base, () => undefined)
      .on("PUT", "/guilds/:guild/bans/:user", () => undefined)
      .on("GET", "/guilds/:guild/bans/:user", () => ({ user: fakeUser(), reason: null }))
    const { members } = client.guilds.ref("1")
    await members.timeout("5", 60_000, "Spam")
    await members.timeout("5", null)
    await members.kick("5")
    await members.ban("5", { reason: "Spam", deleteMessageSeconds: 3600 })
    await members.ban("5", "Spam")
    await members.edit("5", { nickname: null, roleIds: ["9"] })
    expect(await members.fetchBan("5")).toMatchObject({ user: { id: fakeIds.user } })
    expect(rest.requests.slice(0, 6)).toMatchObject([
      { body: { communication_disabled_until: "1970-01-01T00:01:00.000Z" }, reason: "Spam" },
      { body: { communication_disabled_until: null } },
      { method: "DELETE", path: "/guilds/1/members/5" },
      { body: { delete_message_seconds: 3600 }, reason: "Spam" },
      { body: {}, reason: "Spam" },
      { body: { nick: null, roles: ["9"] } },
    ])
    await expect(members.timeout("5", 29 * 86_400_000)).rejects.toThrow("28 days")
  })

  it("manages roles", async () => {
    rest
      .on("POST", "/guilds/:guild/roles", ({ body }) => fakeRole(body as object))
      .on("GET", "/guilds/:guild/roles", () => [fakeRole()])
    const { roles } = client.guilds.ref("1")
    const role = await roles.create({ name: "Mod", color: 0xff0000, permissions: ["BanMembers"] })
    expect(role.permissions).toBeInstanceOf(Permissions)
    expect(role.permissions.has("BanMembers")).toBe(true)
    expect(rest.requests[0]?.body).toMatchObject({ colors: { primary_color: 0xff0000 } })
    expect(await roles.fetchAll()).toHaveLength(1)
  })

  it("creates channels, and refuses those of another guild", async () => {
    rest
      .on("POST", "/guilds/:guild/channels", ({ body }) => ({
        ...fakeTextChannel(),
        ...(body as object),
      }))
      .on("GET", "/channels/:id", () => fakeTextChannel({ guild_id: "2" }))
    const { channels } = client.guilds.ref("1")
    const voice = await channels.create({
      name: "Talk",
      type: "voice",
      userLimit: 5,
      permissionOverwrites: [{ id: "1", type: "role", deny: ["Connect"] }],
    })
    expect(voice.isVoice()).toBe(true)
    expect(rest.requests[0]?.body).toMatchObject({
      type: ChannelType.GuildVoice,
      user_limit: 5,
      permission_overwrites: [{ id: "1", type: 0, allow: "0", deny: String(1n << 20n) }],
    })
    await expect(channels.fetch("3")).rejects.toThrow("not in guild 1")
  })

  it("deletes many messages in batches", async () => {
    rest
      .on("POST", "/channels/:id/messages/bulk-delete", () => undefined)
      .on("DELETE", "/channels/:id/messages/:message", () => undefined)
    const ids = Array.from({ length: 101 }, (_, index) => String(index))
    await client.channels.ref("1").messages.deleteMany([...ids, "0"], "Clean")
    expect(rest.requests).toMatchObject([
      { method: "POST", body: { messages: ids.slice(0, 100) }, reason: "Clean" },
      { method: "DELETE", path: "/channels/1/messages/100" },
    ])
  })

  it("does the rest with messages", async () => {
    rest
      .on("POST", "/channels/:id/messages", () => fakeMessage())
      .on("PUT", "/channels/:id/messages/:message/reactions/:emoji/@me", () => undefined)
      .on("DELETE", "/channels/:id/messages/:message/reactions/:emoji/:user", () => undefined)
      .on("PUT", "/channels/:id/messages/pins/:message", () => undefined)
      .on("POST", "/channels/:id/messages/:message/threads", () => fakeThread())
      .on("GET", "/channels/:id/messages", () => [fakeMessage()])
    const { messages } = client.channels.ref("1", "10")
    const sent = await messages.send("Hi")
    expect(sent.guildId).toBe("10")
    await messages.react("2", "👍")
    await messages.removeReaction("2", { name: "party", id: "3" }, "5")
    await messages.pin("2", "Important")
    await messages.forward("2", "9")
    expect(rest.requests[4]?.body).toMatchObject({
      message_reference: { type: 1, message_id: "2", channel_id: "1" },
    })
    const thread = await messages.startThread("2", "Help")
    expect(thread.name).toBe("help")
    const [found] = await messages.fetchPage({ limit: 1 })
    expect(found?.guildId).toBe("10")
    expect(calls().slice(1, 4)).toEqual([
      "PUT /channels/1/messages/2/reactions/%F0%9F%91%8D/@me",
      "DELETE /channels/1/messages/2/reactions/party%3A3/5",
      "PUT /channels/1/messages/pins/2",
    ])
  })

  it("sends webhook messages from a URL, without showing its token", async () => {
    rest.on("POST", "/webhooks/:id/:token", () => fakeMessage({ webhook_id: "1" }))
    const webhook = client.webhooks.fromUrl("https://discord.com/api/webhooks/1/se-cret_token")
    await webhook.send({ content: "Hi", username: "Logs", threadId: "8" })
    expect(rest.requests[0]).toMatchObject({
      path: "/webhooks/1/se-cret_token",
      query: { wait: true, thread_id: "8" },
      body: { content: "Hi", username: "Logs" },
    })
    expect(() => client.webhooks.fromUrl("https://example.com/secret")).toThrow(
      /^(?!.*example\.com).*not the URL/,
    )
  })

  it("refuses an empty or unsafe ID instead of calling another route", async () => {
    await expect(client.users.fetch("")).rejects.toThrow(TypeError)
    await expect(client.users.fetch("..")).rejects.toThrow(TypeError)
    rest.on("GET", "/users/:id", () => fakeUser())
    await client.users.fetch("1/guilds")
    expect(calls()).toEqual(["GET /users/1%2Fguilds"])
  })
})
