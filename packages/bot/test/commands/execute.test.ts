import { Attachment, MemoryStore, Role, TextChannel, User } from "@glyria/core"
import { fakeCommandInteraction, fakeIds, fakeMember, fakeRole, fakeUser } from "@glyria/testing"
import { fakeMessage } from "@glyria/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GlyriaCommand, GlyriaMessageCommand, GlyriaUserCommand } from "../../src/index.js"
import { settle, startBot, styledText } from "../harness.js"

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const base = (name = "test") => new GlyriaCommand().setName(name).setDescription("Test")

const use = (name: string, data: object = {}, changes: object = {}) =>
  fakeCommandInteraction(name, { data: { id: "1", name, type: 1, ...data } as never, ...changes })

describe("ctx.options", () => {
  it("resolves objects, and leaves out what is not filled in", async () => {
    let options: Record<string, unknown> = {}
    let nick: unknown
    const command = base()
      .addUserOption((o) => o.setName("user").setDescription("d").setRequired())
      .addChannelOption((o) => o.setName("channel").setDescription("d"))
      .addMentionableOption((o) => o.setName("who").setDescription("d"))
      .addAttachmentOption((o) => o.setName("file").setDescription("d"))
      .addIntegerOption((o) => o.setName("count").setDescription("d"))
      .addStringOption((o) => o.setName("missing").setDescription("d"))
      .execute(async (ctx) => {
        options = ctx.options
        nick = ctx.memberOf(ctx.options.user)?.nickname
        await ctx.reply("ok")
      })
    const { send, errors } = await startBot([command])
    const member = { ...fakeMember({ nick: "Nick" }), user: undefined }
    await send(
      use("test", {
        options: [
          { type: 6, name: "user", value: "1" },
          { type: 7, name: "channel", value: "2" },
          { type: 9, name: "who", value: fakeIds.role },
          { type: 11, name: "file", value: "3" },
          { type: 4, name: "count", value: 0 },
        ],
        resolved: {
          users: { 1: fakeUser({ id: "1" }) },
          members: { 1: { ...member, permissions: "0" } },
          channels: { 2: { id: "2", name: "general", type: 0, permissions: "0" } },
          roles: { [fakeIds.role]: fakeRole() },
          attachments: { 3: { id: "3", filename: "a.png", size: 1, url: "u", proxy_url: "p" } },
        },
      }),
    )
    expect(errors).toEqual([])
    expect(options.user).toBeInstanceOf(User)
    expect(options.channel).toBeInstanceOf(TextChannel)
    expect(options.who).toBeInstanceOf(Role)
    expect(options.file).toBeInstanceOf(Attachment)
    expect(options.count).toBe(0)
    expect(options).toHaveProperty("missing", undefined)
    expect(nick).toBe("Nick")
  })

  it("tells to deploy when Discord has another version of the command", async () => {
    const execute = vi.fn()
    const command = base()
      .addStringOption((o) => o.setName("reason").setDescription("d").setRequired())
      .execute(execute)
    const { send, errors, calls } = await startBot([command])
    await send(use("test"))
    expect(execute).not.toHaveBeenCalled()
    expect(String(errors[0])).toContain("Run `glyria deploy`")
    expect(calls).toMatchObject([{ name: "reply", data: { flags: 64 } }])
  })
})

describe("routing", () => {
  it("finds subcommands and context menu commands", async () => {
    const seen: string[] = []
    const { send } = await startBot([
      base("role")
        .addSubcommand((sub) =>
          sub
            .setName("add")
            .setDescription("d")
            .execute(async (ctx) => {
              seen.push("add")
              await ctx.reply("ok")
            }),
        )
        .addSubcommandGroup((group) =>
          group
            .setName("auto")
            .setDescription("d")
            .addSubcommand((sub) =>
              sub
                .setName("on")
                .setDescription("d")
                .addBooleanOption((o) => o.setName("all").setDescription("d"))
                .execute(async (ctx) => {
                  seen.push(`auto on ${ctx.options.all}`)
                  await ctx.reply("ok")
                }),
            ),
        ),
      new GlyriaUserCommand().setName("role").execute(async (ctx) => {
        seen.push(`user ${ctx.target.username}`)
        await ctx.reply("ok")
      }),
      new GlyriaMessageCommand().setName("role").execute(async (ctx) => {
        seen.push(`message ${ctx.target.content}`)
        await ctx.reply("ok")
      }),
    ])
    await send(use("role", { options: [{ type: 1, name: "add", options: [] }] }))
    const on = { type: 1, name: "on", options: [{ type: 5, name: "all", value: true }] }
    await send(use("role", { options: [{ type: 2, name: "auto", options: [on] }] }))
    const user = fakeUser({ id: "1", username: "ada" })
    await send(use("role", { type: 2, target_id: "1", resolved: { users: { 1: user } } }))
    const message = fakeMessage({ id: "1", content: "hi" })
    await send(use("role", { type: 3, target_id: "1", resolved: { messages: { 1: message } } }))
    expect(seen).toEqual(["add", "auto on true", "user ada", "message hi"])
  })

  it("suggests choices while typing", async () => {
    const command = base()
      .addStringOption((o) => o.setName("country").setDescription("d"))
      .addStringOption((o) =>
        o
          .setName("city")
          .setDescription("d")
          .setAutocomplete((ctx) => [
            `${ctx.options.country} ${ctx.value}`,
            { name: "Named", value: "v" },
            ...Array.from({ length: 30 }, (_, index) => `${index}`),
          ]),
      )
      .execute(() => {})
    const { send, calls } = await startBot([command])
    const options = [
      { type: 3, name: "country", value: "fr" },
      { type: 3, name: "city", value: "pa", focused: true },
    ]
    await send(use("test", { options }, { type: 4 }))
    expect(calls[0]?.name).toBe("autocomplete")
    expect(calls[0]?.data.choices).toHaveLength(25)
    expect(calls[0]?.data.choices?.slice(0, 2)).toEqual([
      { name: "fr pa", value: "fr pa" },
      { name: "Named", value: "v" },
    ])
  })

  it("shows nothing when suggestions fail, and tells the developer", async () => {
    const command = base()
      .addStringOption((o) =>
        o
          .setName("city")
          .setDescription("d")
          .setAutocomplete(() => {
            throw new Error("database is down")
          }),
      )
      .execute(() => {})
    const { send, calls, errors } = await startBot([command])
    const options = [{ type: 3, name: "city", value: "", focused: true }]
    await send(use("test", { options }, { type: 4 }))
    expect(calls).toEqual([{ name: "autocomplete", data: { choices: [] } }])
    expect(String(errors[0])).toContain('/test, option "city", failed: database is down')
  })
})

describe("guards", () => {
  it("starts one cooldown per user, shared by copies of the bot", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 })
    const execute = vi.fn((ctx) => ctx.reply("ok"))
    const command = () => base().setCooldown("10s").execute(execute)
    const store = new MemoryStore()
    const first = await startBot([command()], { store })
    const second = await startBot([command()], { store })
    await Promise.all([first.send(use("test")), second.send(use("test"))])
    expect(execute).toHaveBeenCalledTimes(1)
    const refused = [...first.calls, ...second.calls].find(({ data }) => data.embeds)
    expect(refused?.data.flags).toBe(64)
    expect(styledText(refused)).toBe("Not so fast. Try again <t:1010:R>.")
    const other = { member: { ...fakeMember({ user: fakeUser({ id: "9" }) }), permissions: "0" } }
    await first.send(use("test", {}, other))
    expect(execute).toHaveBeenCalledTimes(2)
    vi.setSystemTime(1_010_001)
    await first.send(use("test"))
    expect(execute).toHaveBeenCalledTimes(3)
    expect([...first.errors, ...second.errors]).toEqual([])
  })

  it("checks the permissions of the member, then of the bot", async () => {
    const execute = vi.fn((ctx) => ctx.reply("ok"))
    const command = base()
      .requirePermissions(["BanMembers"])
      .requireBotPermissions(["ManageRoles"])
      .execute(execute)
    const { send, calls } = await startBot([command])
    const can = { member: { ...fakeMember(), permissions: "4" } }
    await send(use("test"))
    await send(use("test", {}, can))
    await send(use("test", {}, { ...can, app_permissions: String(1 << 28) }))
    expect(calls.map(styledText)).toEqual([
      "You need these permissions: Ban Members.",
      "The bot needs these permissions here: Manage Roles.",
      undefined,
    ])
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it("only lets the owner in, and asks Discord once", async () => {
    const execute = vi.fn((ctx) => ctx.reply("ok"))
    const { send, rest, calls } = await startBot([base().setOwnerOnly().execute(execute)])
    let asked = 0
    let owner = "9"
    rest.on("GET", "/applications/@me", () => {
      asked++
      return { id: fakeIds.bot, owner: { id: owner }, team: null }
    })
    await send(use("test"))
    await send(use("test"))
    expect(execute).not.toHaveBeenCalled()
    expect(asked).toBe(1)
    expect(styledText(calls[0])).toBe("Only the owner of the bot can use this.")
    owner = fakeIds.user
    const other = await startBot([base().setOwnerOnly().execute(execute)])
    other.rest.on("GET", "/applications/@me", () => ({ owner: { id: owner }, team: null }))
    await other.send(use("test"))
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it("applies the restrictions of a command to its subcommands", async () => {
    const execute = vi.fn()
    const command = base()
      .requirePermissions(["BanMembers"])
      .addSubcommand((sub) => sub.setName("a").setDescription("d").execute(execute))
    const { send, calls } = await startBot([command])
    await send(use("test", { options: [{ type: 1, name: "a" }] }))
    expect(execute).not.toHaveBeenCalled()
    expect(styledText(calls[0])).toContain("Ban Members")
  })
})

it("handles an interaction only once", async () => {
  const execute = vi.fn((ctx) => ctx.reply("ok"))
  const { gateway } = await startBot([base().execute(execute)])
  const interaction = { ...use("test"), id: "1" }
  await gateway.emit("INTERACTION_CREATE", interaction)
  await gateway.emit("INTERACTION_CREATE", interaction)
  await settle()
  expect(execute).toHaveBeenCalledTimes(1)
})
