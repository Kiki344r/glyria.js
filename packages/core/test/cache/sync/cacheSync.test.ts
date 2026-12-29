import type { ClientOptions, GlyriaClient } from "@glyria/core"
import { ChannelType } from "@glyria/core"
import type { FakeGateway } from "@glyria/testing"
import {
  fakeGuild,
  fakeGuildMessage,
  fakeIds,
  fakeMember,
  fakeMessage,
  fakeRole,
  fakeTextChannel,
  fakeThread,
  fakeUser,
  SlowCache,
} from "@glyria/testing"
import { beforeEach, describe, expect, it } from "vitest"
import { connectBot } from "../../connect.js"

const guildId = fakeIds.guild
const emoji = { id: null, name: "👍" }

describe("cache updates", () => {
  let client: GlyriaClient
  let gateway: FakeGateway
  let cache: SlowCache

  const start = async (options: Partial<ClientOptions> = {}) => {
    cache = new SlowCache(0)
    ;({ client, gateway } = await connectBot({ cache, ...options }, { guildIds: [guildId] }))
  }
  /** Sends events, and waits until the cache has them. */
  const send = async (...events: [name: string, data: unknown][]) => {
    for (const [name, data] of events) await gateway.emit(name, data)
    await client.detach()
    await client.login()
  }

  beforeEach(() => start())

  it("fills everything from GUILD_CREATE", async () => {
    const bot = fakeMember({ user: fakeUser({ id: fakeIds.bot }) })
    await send([
      "GUILD_CREATE",
      fakeGuild({
        members: [fakeMember(), bot],
        // Discord leaves guild_id out here.
        channels: [{ ...fakeTextChannel(), guild_id: undefined } as never],
        threads: [fakeThread()],
      }),
    ])
    const guild = await client.guilds.cache.get(guildId)
    expect(guild?.name).toBe("Glyria")
    expect(guild?.joinedAt).toBeInstanceOf(Date)
    expect(guild?.memberCount).toBeUndefined()
    expect(guild?.raw).not.toHaveProperty("channels")
    const channels = await client.guilds.ref(guildId).channels.cache.list()
    expect(channels.map((channel) => channel.guildId)).toEqual([guildId, guildId])
    expect(await client.guilds.ref(guildId).roles.cache.list()).toHaveLength(1)
    expect(await client.guilds.ref(guildId).members.cache.list()).toHaveLength(2)
    expect((await client.users.cache.get(fakeIds.user))?.username).toBe("alice")
  })

  it("only keeps the bot as a member without the GuildMembers intent", async () => {
    await start({ intents: ["Guilds", "GuildMessages"] })
    const bot = fakeMember({ user: fakeUser({ id: fakeIds.bot }) })
    await send(
      ["GUILD_CREATE", fakeGuild({ members: [fakeMember(), bot] })],
      ["MESSAGE_CREATE", fakeGuildMessage()],
    )
    const members = await client.guilds.ref(guildId).members.cache.list()
    expect(members.map(({ id }) => id)).toEqual([fakeIds.bot])
  })

  it("forgets what disappeared during an outage", async () => {
    await send(["GUILD_CREATE", fakeGuild()], ["GUILD_DELETE", { id: guildId, unavailable: true }])
    expect(await client.guilds.cache.get(guildId)).toBeDefined()
    await send(["GUILD_CREATE", fakeGuild({ channels: [fakeTextChannel({ id: "9" })] })])
    const channels = await client.guilds.ref(guildId).channels.cache.list()
    expect(channels.map(({ id }) => id)).toEqual(["9"])
  })

  it("removes a guild the bot left, now or while it was offline", async () => {
    await send(
      ["GUILD_CREATE", fakeGuild()],
      ["MESSAGE_CREATE", fakeGuildMessage()],
      ["GUILD_DELETE", { id: guildId }],
    )
    expect(await cache.list("channel")).toEqual([])
    expect(await cache.list("message")).toEqual([])
    await send(["GUILD_CREATE", fakeGuild()], ["READY", { user: client.user.raw, guilds: [] }])
    expect(await cache.list("guild")).toEqual([])
  })

  it("updates a guild and its roles", async () => {
    const previous: (string | undefined)[] = []
    client.on("guildUpdate", (event) => previous.push(event.previous?.name))
    client.on("guildRoleUpdate", (event) => previous.push(event.previous?.name))
    client.on("guildRoleDelete", (event) => previous.push(event.previous?.name))
    const changed = { ...fakeGuild({ name: "Renamed" }), joined_at: undefined }
    await send(
      ["GUILD_CREATE", fakeGuild()],
      ["GUILD_UPDATE", changed],
      ["GUILD_ROLE_CREATE", { guild_id: guildId, role: fakeRole() }],
      ["GUILD_ROLE_UPDATE", { guild_id: guildId, role: fakeRole({ name: "Admin" }) }],
    )
    const guild = await client.guilds.cache.get(guildId)
    expect(guild?.name).toBe("Renamed")
    expect(guild?.joinedAt).toBeInstanceOf(Date)
    expect(guild?.raw.roles.map(({ name }) => name)).toEqual(["@everyone", "Admin"])
    await send(["GUILD_ROLE_DELETE", { guild_id: guildId, role_id: fakeIds.role }])
    expect(await client.guilds.ref(guildId).roles.cache.get(fakeIds.role)).toBeUndefined()
    expect(previous).toEqual(["Glyria", "Moderator", "Admin"])
  })

  it("updates emojis and stickers", async () => {
    await start({ intents: ["Guilds", "GuildExpressions"] })
    const previous: unknown[] = []
    client.on("guildEmojisUpdate", (event) => previous.push(event.previous?.length))
    await send(
      ["GUILD_CREATE", fakeGuild()],
      ["GUILD_EMOJIS_UPDATE", { guild_id: guildId, emojis: [{ id: "1", name: "a" }] }],
      ["GUILD_STICKERS_UPDATE", { guild_id: guildId, stickers: [{ id: "2" }] }],
    )
    const guild = await client.guilds.cache.get(guildId)
    expect(guild?.raw.emojis).toHaveLength(1)
    expect(guild?.raw.stickers).toHaveLength(1)
    expect(previous).toEqual([0])
  })

  it("deletes the threads and messages of a deleted channel", async () => {
    await send(
      ["GUILD_CREATE", fakeGuild({ threads: [fakeThread()] })],
      ["CHANNEL_CREATE", fakeTextChannel({ id: "9" })],
      ["MESSAGE_CREATE", fakeGuildMessage({ id: "1" })],
      ["MESSAGE_CREATE", fakeGuildMessage({ id: "2", channel_id: fakeIds.thread })],
      ["MESSAGE_CREATE", fakeGuildMessage({ id: "3", channel_id: "9" })],
      ["CHANNEL_DELETE", fakeTextChannel()],
    )
    expect((await cache.list("channel")).map(({ id }) => id)).toEqual(["9"])
    expect((await cache.list("message")).map(({ id }) => id)).toEqual(["3"])
  })

  it("follows channels and threads", async () => {
    const previous: unknown[] = []
    client.on("channelUpdate", (event) => previous.push(event.previous?.type))
    client.on("threadUpdate", (event) => previous.push(event.previous?.name))
    client.on("threadDelete", (event) => previous.push(event.previous?.name))
    await send(
      ["CHANNEL_CREATE", fakeTextChannel()],
      ["CHANNEL_UPDATE", fakeTextChannel({ name: "renamed" })],
      ["THREAD_CREATE", { ...fakeThread(), newly_created: true }],
      ["THREAD_UPDATE", fakeThread({ name: "solved" })],
    )
    expect(await cache.get("channel", fakeIds.thread)).not.toHaveProperty("newly_created")
    await send(["THREAD_DELETE", { ...fakeThread() }])
    expect((await cache.list("channel")).map((channel) => channel.name)).toEqual(["renamed"])
    expect(previous).toEqual([ChannelType.GuildText, "help", "solved"])
  })

  it("replaces the threads of the synced channels only", async () => {
    await send(
      ["THREAD_CREATE", fakeThread({ id: "1" })],
      ["THREAD_CREATE", fakeThread({ id: "2" })],
      ["THREAD_CREATE", fakeThread({ id: "3", parent_id: "other" })],
      [
        "THREAD_LIST_SYNC",
        {
          guild_id: guildId,
          channel_ids: [fakeIds.channel],
          threads: [fakeThread({ id: "2" }), fakeThread({ id: "4" })],
          members: [],
        },
      ],
    )
    expect((await cache.list("channel")).map(({ id }) => id).sort()).toEqual(["2", "3", "4"])
  })

  it("follows members and users", async () => {
    const previous: unknown[] = []
    client.on("guildMemberUpdate", (event) => previous.push(event.previous?.nickname))
    client.on("guildMemberRemove", (event) => previous.push(event.previous?.nickname))
    const user = fakeUser({ username: "bob" })
    await send(
      ["GUILD_MEMBER_ADD", { ...fakeMember({ nick: "before", mute: true }), guild_id: guildId }],
      ["GUILD_MEMBER_UPDATE", { guild_id: guildId, user, nick: "after", roles: ["1"] }],
    )
    const member = await client.guilds.ref(guildId).members.cache.get(fakeIds.user)
    expect(member?.raw).toMatchObject({ nick: "after", mute: true, roles: ["1"] })
    expect((await client.users.cache.get(fakeIds.user))?.username).toBe("bob")
    await send(["GUILD_MEMBER_REMOVE", { guild_id: guildId, user }])
    expect(await client.guilds.ref(guildId).members.cache.list()).toEqual([])
    expect(previous).toEqual(["before", "after"])
  })

  it("follows messages", async () => {
    const previous: unknown[] = []
    client.on("messageUpdate", (event) => previous.push(event.previous?.content))
    client.on("messageDelete", (event) => previous.push(event.previous?.content))
    client.on("messageDeleteBulk", (event) => previous.push(event.previous.map(({ id }) => id)))
    const ids = { channel_id: fakeIds.channel, guild_id: guildId }
    await send(
      ["MESSAGE_CREATE", fakeGuildMessage({ id: "1" })],
      ["MESSAGE_UPDATE", fakeGuildMessage({ id: "1", content: "Edited" })],
      ["MESSAGE_DELETE", { id: "1", ...ids }],
      ["MESSAGE_CREATE", fakeGuildMessage({ id: "2" })],
      ["MESSAGE_DELETE_BULK", { ids: ["2", "3"], ...ids }],
    )
    expect(previous).toEqual(["Hello", "Edited", ["2"]])
    expect(await cache.list("message")).toEqual([])
  })

  it("does not take a webhook for a user", async () => {
    await send(["MESSAGE_CREATE", { ...fakeMessage(), webhook_id: "1" }])
    expect(await cache.list("user")).toEqual([])
  })

  it("counts reactions", async () => {
    const reaction = { message_id: "1", channel_id: "2", guild_id: guildId, burst: false }
    const reactions = async () => (await cache.get("message", "1"))?.reactions
    await send(
      ["MESSAGE_CREATE", fakeGuildMessage({ id: "1" })],
      ["MESSAGE_REACTION_ADD", { ...reaction, user_id: "5", emoji }],
      ["MESSAGE_REACTION_ADD", { ...reaction, user_id: fakeIds.bot, emoji }],
      ["MESSAGE_REACTION_ADD", { ...reaction, user_id: "5", emoji: { id: "9", name: "x" } }],
    )
    expect(await reactions()).toMatchObject([
      { count: 2, me: true, emoji },
      { count: 1, me: false },
    ])
    await send(
      ["MESSAGE_REACTION_REMOVE", { ...reaction, user_id: fakeIds.bot, emoji }],
      ["MESSAGE_REACTION_REMOVE_EMOJI", { ...reaction, emoji: { id: "9", name: "renamed" } }],
    )
    expect(await reactions()).toMatchObject([{ count: 1, me: false, emoji }])
    await send(["MESSAGE_REACTION_REMOVE_ALL", reaction])
    expect(await reactions()).toEqual([])
  })
})
