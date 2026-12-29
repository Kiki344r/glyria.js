import type { AnyChannel, GlyriaClient } from "@glyria/core"
import {
  Attachment,
  ChannelType,
  createChannel,
  DMChannel,
  ForumChannel,
  Guild,
  Member,
  Message,
  OtherChannel,
  Role,
  TextChannel,
  ThreadChannel,
  User,
  VoiceChannel,
  Webhook,
} from "@glyria/core"
import type { FakeRest } from "@glyria/testing"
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
} from "@glyria/testing"
import { inspect } from "node:util"
import type { APIAttachment, APIChannel, APIWebhook } from "discord-api-types/v10"
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest"
import { createBot } from "../connect.js"

describe("structures", () => {
  let client: GlyriaClient
  let rest: FakeRest

  beforeEach(() => {
    ;({ client, rest } = createBot())
  })

  it("reads users", () => {
    const user = new User(client, fakeUser({ id: "175928847299117063" }))
    expect(user.createdAt.toISOString()).toBe("2016-04-30T11:18:25.796Z")
    expect(user.displayName).toBe("Alice")
    expect(`${user}`).toBe("<@175928847299117063>")
    expect(user.avatarUrl()).toContain("https://cdn.discordapp.com/embed/avatars/")
    const animated = new User(client, fakeUser({ avatar: "a_hash" }))
    expect(animated.avatarUrl({ size: 256 })).toMatch(/avatars\/\d+\/a_hash\.\w+\?.*size=256/)
  })

  it("reads members", () => {
    const until = new Date(Date.now() + 60_000)
    const member = new Member(client, "1", {
      ...fakeMember({ roles: ["9"] }),
      user: fakeUser(),
      communication_disabled_until: until.toISOString(),
    })
    expect(member.displayName).toBe("Alice")
    expect(member.hasRole("9")).toBe(true)
    expect(member.timedOutUntil).toEqual(until)
    expect(member.permissions).toBeUndefined()
  })

  it("reads guilds and roles", () => {
    const guild = new Guild(client, fakeGuild({ system_channel_id: "5" }))
    expect(guild.systemChannel?.id).toBe("5")
    expect(guild.memberCount).toBe(1)
    expect(guild.members.guildId).toBe(guild.id)
    const role = new Role(client, guild.id, fakeRole({ permissions: "4" }))
    expect(role.permissions.toArray()).toEqual(["BanMembers"])
  })

  it("does everyday actions on a message", async () => {
    rest
      .on("POST", "/channels/:id/messages", () => fakeMessage())
      .on("PATCH", "/channels/:id/messages/:message", () => fakeMessage())
      .on("DELETE", "/channels/:id/messages/:message", () => undefined)
    const message = new Message(client, fakeGuildMessage())
    expect(message.author.username).toBe("alice")
    expect(message.member?.guildId).toBe(fakeIds.guild)
    const reply = await message.reply("Pong")
    expect(reply.guildId).toBe(fakeIds.guild)
    await message.edit("Changed")
    await message.delete()
    expect(rest.requests).toMatchObject([
      { method: "POST", body: { message_reference: { message_id: fakeIds.message } } },
      { method: "PATCH", body: { content: "Changed" } },
      { method: "DELETE", path: `/channels/${fakeIds.channel}/messages/${fakeIds.message}` },
    ])
  })

  it("reads messages without content, or of an unknown type", () => {
    const raw = fakeMessage({ content: "", type: 999 as 0 })
    delete raw.components
    const message = new Message(client, raw)
    expect(message.components).toEqual([])
    expect(message.type).toBe(999)
    expect(message.guild).toBeUndefined()
  })

  it("reads attachments", () => {
    const raw = { id: "1", filename: "a.png", size: 3, url: "https://x", proxy_url: "https://y" }
    expect(new Attachment(raw as APIAttachment).raw).toBe(raw)
  })

  it("hides the token of webhooks", async () => {
    const raw = { id: "1", type: 1, name: "Logs", token: "secret", url: "https://x/secret" }
    const webhook = new Webhook(client, raw as APIWebhook)
    expect(inspect(webhook, { depth: 5 })).not.toContain("secret")
    rest.on("POST", "/webhooks/1/secret", () => fakeMessage())
    await webhook.send("Hi")
    const followed = { ...raw, token: undefined } as unknown
    await expect(new Webhook(client, followed as APIWebhook).send("Hi")).rejects.toThrow(
      "did not give its token",
    )
  })
})

describe("channels", () => {
  const { client, rest } = createBot()
  const create = (type: number): AnyChannel =>
    createChannel(client, { ...fakeTextChannel(), type } as APIChannel)

  it("creates the class of each kind, even unknown", () => {
    const classes = [
      [ChannelType.GuildText, TextChannel],
      [ChannelType.GuildAnnouncement, TextChannel],
      [ChannelType.GuildVoice, VoiceChannel],
      [ChannelType.GuildStageVoice, VoiceChannel],
      [ChannelType.GuildForum, ForumChannel],
      [ChannelType.GuildMedia, ForumChannel],
      [ChannelType.PublicThread, ThreadChannel],
      [ChannelType.DM, DMChannel],
      [ChannelType.GuildDirectory, OtherChannel],
      [999, OtherChannel],
    ] as const
    for (const [type, expected] of classes) expect(create(type)).toBeInstanceOf(expected)
    expect(create(999)).toMatchObject({ obfuscated: false })
  })

  it("narrows by type or with a method", () => {
    const channel = create(ChannelType.GuildText)
    if (channel.type === ChannelType.GuildVoice) expectTypeOf(channel).toEqualTypeOf<VoiceChannel>()
    if (channel.isThread()) expectTypeOf(channel.archived).toBeBoolean()
    if (channel.isGuildBased()) expectTypeOf(channel.guildId).toBeString()
    if (channel.isSendable()) expectTypeOf(channel.send).toBeFunction()
    expect(channel.isSendable()).toBe(true)
    expect(channel.isGuildBased()).toBe(true)
    expect(channel.isDM()).toBe(false)
    expect(create(ChannelType.GuildForum).isSendable()).toBe(false)
    expect(create(ChannelType.DM).isGuildBased()).toBe(false)
  })

  it("detects a hidden channel by its flag", () => {
    const flags = 1 << 17
    const channel = createChannel(client, fakeTextChannel({ name: "___hidden___", flags }))
    expect(channel.obfuscated).toBe(true)
    expect(create(ChannelType.GuildText).obfuscated).toBe(false)
  })

  it("creates threads and posts", async () => {
    rest.requests.length = 0
    rest.on("POST", "/channels/:id/threads", () => fakeThread())
    const text = createChannel(client, fakeTextChannel()) as TextChannel
    const thread = await text.createThread({ name: "Staff", private: true, invitable: false })
    expect(thread.parentId).toBe(text.id)
    const forum = create(ChannelType.GuildForum) as ForumChannel
    const files = [{ name: "a.txt", data: "a" }]
    await forum.createPost({ name: "Bug", message: { content: "It broke", files }, tagIds: ["1"] })
    expect(rest.requests).toMatchObject([
      { body: { name: "Staff", type: ChannelType.PrivateThread, invitable: false } },
      {
        body: { name: "Bug", applied_tags: ["1"], message: { content: "It broke" } },
        files: [{ name: "a.txt" }],
      },
    ])
  })
})
