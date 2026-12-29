import { ChannelType } from "discord-api-types/v10"
import { describe, expect, it } from "vitest"
import { GlyriaCommand, GlyriaMessageCommand, GlyriaUserCommand } from "../../src/index.js"

const base = (name = "test") => new GlyriaCommand().setName(name).setDescription("Test")

describe("toJSON()", () => {
  it("sends nothing Discord does not need", () => {
    expect(base("ping").toJSON()).toEqual({ type: 1, name: "ping", description: "Test" })
  })

  it("has every setting and option", () => {
    const command = base("ban")
      .setNameLocalizations({ fr: "bannir" })
      .setDescriptionLocalizations({ fr: "Bannir un membre" })
      .setGuildOnly()
      .setDefaultPermissions(["BanMembers"])
      .setInstallationTypes(["GuildInstall"])
      .setNsfw()
      .addStringOption((o) =>
        o
          .setName("level")
          .setDescription("d")
          .setRequired()
          .setChoices(["low", { name: "High", value: "high", nameLocalizations: { fr: "Haut" } }]),
      )
      .addStringOption((o) => o.setName("text").setDescription("d").setMinLength(2).setMaxLength(5))
      .addIntegerOption((o) =>
        o
          .setName("days")
          .setDescription("d")
          .setMinValue(0)
          .setMaxValue(7)
          .setAutocomplete(() => [1]),
      )
      .addChannelOption((o) =>
        o.setName("logs").setDescription("d").setChannelTypes([ChannelType.GuildText]),
      )
      .addAttachmentOption((o) =>
        o.setName("proof").setDescription("d").setFileTypes(["image", ".tar.gz"]),
      )
    expect(command.toJSON()).toEqual({
      type: 1,
      name: "ban",
      name_localizations: { fr: "bannir" },
      description: "Test",
      description_localizations: { fr: "Bannir un membre" },
      contexts: [0],
      default_member_permissions: "4",
      integration_types: [0],
      nsfw: true,
      options: [
        {
          type: 3,
          name: "level",
          description: "d",
          required: true,
          choices: [
            { name: "low", value: "low" },
            { name: "High", value: "high", name_localizations: { fr: "Haut" } },
          ],
        },
        { type: 3, name: "text", description: "d", min_length: 2, max_length: 5 },
        { type: 4, name: "days", description: "d", min_value: 0, max_value: 7, autocomplete: true },
        { type: 7, name: "logs", description: "d", channel_types: [0] },
        { type: 11, name: "proof", description: "d", file_types: ["image", ".tar.gz"] },
      ],
    })
  })

  it("has subcommands and groups", () => {
    const command = base("role")
      .setLocations(["Guild", "PrivateChannel"])
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("d")
          .addRoleOption((o) => o.setName("role").setDescription("d")),
      )
      .addSubcommandGroup((group) =>
        group
          .setName("auto")
          .setDescription("d")
          .addSubcommand((sub) => sub.setName("on").setDescription("d")),
      )
    expect(command.toJSON()).toMatchObject({
      contexts: [0, 2],
      options: [
        { type: 1, name: "add", options: [{ type: 8, name: "role" }] },
        { type: 2, name: "auto", options: [{ type: 1, name: "on" }] },
      ],
    })
  })

  it("has context menu commands without a description", () => {
    expect(new GlyriaUserCommand().setName("Show avatar").toJSON()).toEqual({
      type: 2,
      name: "Show avatar",
    })
    expect(new GlyriaMessageCommand().setName("Report").setGuildOnly().toJSON()).toEqual({
      type: 3,
      name: "Report",
      contexts: [0],
    })
  })
})

describe("limits of Discord", () => {
  it("reports every problem at once, and where", () => {
    const command = new GlyriaCommand()
      .setName("My Command")
      .addStringOption((o) => o.setName("a").setDescription("d"))
      .addStringOption((o) =>
        o
          .setName("a")
          .setDescription("x".repeat(101))
          .setRequired()
          .setMinLength(5)
          .setMaxLength(2)
          .setChoices(["x"])
          .setAutocomplete(() => []),
      )
    expect(() => command.toJSON()).toThrowErrorMatchingInlineSnapshot(`
      [TypeError: Discord would refuse the command /My Command:
      - the command has an invalid name "My Command". Use 1 to 32 lowercase letters, digits, "-" or "_", without spaces.
      - the command has no description. Call setDescription().
      - the command has two options or subcommands named "a".
      - option "a" has a description of 101 characters, 100 at most.
      - option "a" cannot have both setChoices() and setAutocomplete(). Remove one.
      - option "a" has a minimum (5) above its maximum (2).
      - option "a" is required, so it must be added before the optional one "a".]
    `)
  })

  it.each([
    ["no name", new GlyriaCommand().setDescription("d"), "has no name"],
    ["a space in the name", base("a b"), "invalid name"],
    ["a long menu name", new GlyriaUserCommand().setName("x".repeat(33)), "33 characters"],
    ["an unknown language", base().setNameLocalizations({ xx: "a" } as never), '"xx"'],
    ["an invalid translation", base().setNameLocalizations({ fr: "Ab" }), 'translation "fr"'],
    [
      "too many options",
      Array.from({ length: 26 }).reduce<GlyriaCommand<object>>(
        (command, _, index) =>
          command.addBooleanOption((o) => o.setName(`o${index}`).setDescription("d")),
        base(),
      ),
      "26 options",
    ],
    [
      "too many choices",
      base().addIntegerOption((o) =>
        o
          .setName("n")
          .setDescription("d")
          .setChoices(Array.from({ length: 26 }, (_, i) => i)),
      ),
      "26 choices",
    ],
    [
      "decimals in a whole number",
      base().addIntegerOption((o) => o.setName("n").setDescription("d").setMinValue(1.5)),
      "invalid minimum: 1.5",
    ],
    [
      "a file type without a dot",
      base().addAttachmentOption((o) =>
        o
          .setName("n")
          .setDescription("d")
          .setFileTypes(["pdf"] as never),
      ),
      'invalid file type "pdf"',
    ],
    [
      "an empty group",
      base().addSubcommandGroup((group) => group.setName("g").setDescription("d")),
      'group "g" is empty',
    ],
    [
      "options next to subcommands",
      base()
        .addSubcommand((sub) => sub.setName("s").setDescription("d"))
        .addBooleanOption((o) => o.setName("b").setDescription("d")),
      "both subcommands and options",
    ],
    [
      "too many characters",
      Array.from({ length: 4 }).reduce<GlyriaCommand<object>>(
        (command, _, index) =>
          command.addStringOption((o) =>
            o
              .setName(`o${index}`)
              .setDescription("d")
              .setChoices(
                Array.from({ length: 25 }, (_, i) => ({
                  name: `${i}`.padEnd(50, "n"),
                  value: `${i}`.padEnd(50, "v"),
                })),
              ),
          ),
        base(),
      ),
      "8000 at most",
    ],
  ])("refuses %s", (_name, command, message) => {
    expect(() => command.toJSON()).toThrow(message)
  })

  it("refuses setGuildOnly() with setLocations(), and unknown locations", () => {
    expect(() => base().setGuildOnly().setLocations(["BotDM"]).toJSON()).toThrow("contradict")
    expect(() =>
      base()
        .setLocations(["DM" as never])
        .toJSON(),
    ).toThrow("Use one of: Guild, BotDM, PrivateChannel")
  })

  it("refuses an option that is not returned", () => {
    expect(() => base().addStringOption((() => undefined) as never)).toThrow("must return")
  })
})
