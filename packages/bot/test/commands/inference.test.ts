import type {
  AnyChannel,
  Attachment,
  ForumChannel,
  GuildRef,
  Member,
  Message,
  Role,
  TextChannel,
  User,
} from "@glyria/core"
import { ChannelType } from "discord-api-types/v10"
import { describe, expectTypeOf, it } from "vitest"
import type { CommandOptions, GlyriaHandler } from "../../src/index.js"
import { GlyriaCommand, GlyriaMessageCommand, GlyriaUserCommand } from "../../src/index.js"

const base = () => new GlyriaCommand().setName("test").setDescription("Test")

describe("types of ctx.options", () => {
  it("has the type and the presence of every option", () => {
    const command = base()
      .addStringOption((o) => o.setName("text").setDescription("d").setRequired())
      .addIntegerOption((o) => o.setName("count").setDescription("d").setMinValue(1))
      .addNumberOption((o) => o.setName("ratio").setDescription("d").setRequired(false))
      .addBooleanOption((o) => o.setName("silent").setDescription("d"))
      .addUserOption((o) => o.setRequired().setName("user").setDescription("d"))
      .addRoleOption((o) => o.setName("role").setDescription("d"))
      .addMentionableOption((o) => o.setName("who").setDescription("d"))
      .addChannelOption((o) => o.setName("channel").setDescription("d"))
      .addAttachmentOption((o) => o.setName("file").setDescription("d").setFileTypes([".pdf"]))
    expectTypeOf<CommandOptions<typeof command>>().toEqualTypeOf<{
      text: string
      count: number | undefined
      ratio: number | undefined
      silent: boolean | undefined
      user: User
      role: Role | undefined
      who: User | Role | undefined
      channel: AnyChannel | undefined
      file: Attachment | undefined
    }>()
    command.execute((ctx) => {
      expectTypeOf(ctx.options.user).toEqualTypeOf<User>()
      expectTypeOf(ctx.guild).toEqualTypeOf<GuildRef | undefined>()
      // @ts-expect-error -- Not an option of this command.
      void ctx.options.unknown
    })
  })

  it("narrows choices and channel types, in any order", () => {
    const level = base()
      .addStringOption((o) =>
        o.setChoices(["easy", "hard"]).setRequired().setName("level").setDescription("d"),
      )
      .addIntegerOption((o) =>
        o
          .setName("size")
          .setDescription("d")
          .setChoices([
            { name: "Small", value: 1 },
            { name: "Large", value: 2 },
          ]),
      )
      .addChannelOption((o) =>
        o
          .setName("channel")
          .setDescription("d")
          .setChannelTypes([ChannelType.GuildText, ChannelType.GuildForum])
          .setRequired(),
      )
    expectTypeOf<CommandOptions<typeof level>>().toEqualTypeOf<{
      level: "easy" | "hard"
      size: 1 | 2 | undefined
      channel: TextChannel | ForumChannel
    }>()
    level.execute((ctx) => {
      expectTypeOf(ctx.options.level).toEqualTypeOf<"easy" | "hard">()
    })
    // @ts-expect-error -- A text is not a number.
    base().addIntegerOption((o) => o.setName("n").setDescription("d").setChoices(["one"]))
  })

  it("knows that a guild only command has a guild", () => {
    base()
      .setGuildOnly()
      .addUserOption((o) => o.setName("user").setDescription("d").setRequired())
      .execute((ctx) => {
        expectTypeOf(ctx.guild).toEqualTypeOf<GuildRef>()
        expectTypeOf(ctx.member).toEqualTypeOf<Member>()
        expectTypeOf(ctx.memberOf(ctx.options.user)).toEqualTypeOf<Member | undefined>()
      })
      .onConfirm((ctx) => {
        expectTypeOf(ctx.guild).toEqualTypeOf<GuildRef>()
        expectTypeOf(ctx.options).toEqualTypeOf<{ user: User }>()
      })
  })

  it("gives each subcommand its own options, and the guild of its command", () => {
    const command = base()
      .setGuildOnly()
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("d")
          .addRoleOption((o) => o.setName("role").setDescription("d").setRequired())
          .execute((ctx) => {
            expectTypeOf(ctx.options).toEqualTypeOf<{ role: Role }>()
            expectTypeOf(ctx.guild).toEqualTypeOf<GuildRef>()
          }),
      )
      .addSubcommandGroup((group) =>
        group
          .setName("logs")
          .setDescription("d")
          .addSubcommand((sub) =>
            sub
              .setName("on")
              .setDescription("d")
              .execute((ctx) => {
                expectTypeOf(ctx.guild).toEqualTypeOf<GuildRef>()
              }),
          ),
      )
    expectTypeOf(command).toMatchTypeOf<GlyriaHandler>()
  })

  it("types the target of context menu commands", () => {
    const user = new GlyriaUserCommand().execute((ctx) => {
      expectTypeOf(ctx.target).toEqualTypeOf<User>()
    })
    const message = new GlyriaMessageCommand().setGuildOnly().execute((ctx) => {
      expectTypeOf(ctx.target).toEqualTypeOf<Message>()
      expectTypeOf(ctx.member).toEqualTypeOf<Member>()
    })
    expectTypeOf([user, message]).toMatchTypeOf<GlyriaHandler[]>()
  })
})
