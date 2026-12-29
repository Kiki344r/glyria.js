---
title: Commands
description: Slash commands, options, subcommands, context menus, guards and cooldowns.
order: 2
---

Each file of `src/commands/` exports one command as its default export. After a change of a definition, run [`glyria deploy`](../cli/deploy.md).

## Options

`ctx.options` takes its types from the options you add.

```ts
// src/commands/ban.ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ban")
  .setDescription("Ban a member")
  .setGuildOnly()
  .requirePermissions(["BanMembers"])
  .requireBotPermissions(["BanMembers"])
  .addUserOption((option) => option.setName("user").setDescription("Who to ban").setRequired())
  .addStringOption((option) => option.setName("reason").setDescription("Why"))
  .execute(async (ctx) => {
    // user: User, reason: string | undefined
    const { user, reason } = ctx.options
    await ctx.guild.members.ban(user.id, reason)
    await ctx.success(`${user} was banned.`)
  })
```

An option is optional unless you call `setRequired()`. Put the required options first.

| Method | Type in `ctx.options` |
|---|---|
| `addStringOption` | `string` |
| `addIntegerOption`, `addNumberOption` | `number` |
| `addBooleanOption` | `boolean` |
| `addUserOption` | `User` |
| `addChannelOption` | `AnyChannel`, or narrower with `setChannelTypes` |
| `addRoleOption` | `Role` |
| `addMentionableOption` | `User` or `Role` |
| `addAttachmentOption` | `Attachment` |

`ctx.memberOf(user)` gives the member behind a user option. It returns `undefined` when the user is not in the server.

## Limits of an option

```ts
import { ChannelType, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("post")
  .setDescription("Post a message")
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("Where")
      .setChannelTypes([ChannelType.GuildText])
      .setRequired(),
  )
  .addStringOption((option) =>
    option.setName("text").setDescription("What").setMinLength(1).setMaxLength(500).setRequired(),
  )
  .addIntegerOption((option) =>
    option.setName("copies").setDescription("How many").setMinValue(1).setMaxValue(3),
  )
  .addAttachmentOption((option) =>
    option.setName("image").setDescription("Picture").setFileTypes(["image"]),
  )
  .execute(async (ctx) => {
    const { channel, text, copies = 1, image } = ctx.options
    for (let copy = 0; copy < copies; copy++) {
      await channel.send(image ? `${text}\n${image.url}` : text)
    }
    await ctx.success("Posted", { ephemeral: true })
  })
```

## Choices

Choices become the type of the option.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("play")
  .setDescription("Start a game")
  .addStringOption((option) =>
    option.setName("level").setDescription("Difficulty").setChoices(["easy", "hard"]).setRequired(),
  )
  .addIntegerOption((option) =>
    option
      .setName("rounds")
      .setDescription("Length")
      .setChoices([
        { name: "Short", value: 3 },
        { name: "Long", value: 10 },
      ]),
  )
  .execute(async (ctx) => {
    // level: "easy" | "hard", rounds: 3 | 10 | undefined
    const { level, rounds = 3 } = ctx.options
    await ctx.reply(`Level ${level}, ${rounds} rounds`)
  })
```

## Autocomplete

The function receives what the user typed in `ctx.value`. It has 3 seconds to answer. Discord shows the first 25 suggestions.

```ts
import { GlyriaCommand } from "@glyria/bot"

const cities = ["Lyon", "Paris", "Tokyo"]

export default new GlyriaCommand()
  .setName("weather")
  .setDescription("Weather of a city")
  .addStringOption((option) =>
    option
      .setName("city")
      .setDescription("City")
      .setRequired()
      .setAutocomplete((ctx) =>
        cities.filter((city) => city.toLowerCase().startsWith(ctx.value.toLowerCase())),
      ),
  )
  .execute(async (ctx) => {
    await ctx.reply(`Looking at ${ctx.options.city}`)
  })
```

A user can still send a value that was not suggested. Check it.

## Subcommands

A command with subcommands has no options and no `execute()` of its own.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("role")
  .setDescription("Manage roles")
  .setGuildOnly()
  .addSubcommand((subcommand) =>
    subcommand
      .setName("add")
      .setDescription("Give a role")
      .addUserOption((option) => option.setName("user").setDescription("Who").setRequired())
      .addRoleOption((option) => option.setName("role").setDescription("Which").setRequired())
      .execute(async (ctx) => {
        const { user, role } = ctx.options
        await ctx.guild.members.addRole(user.id, role.id)
        await ctx.success(`${user} has the role ${role}.`)
      }),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("list")
      .setDescription("Show roles")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("all")
          .setDescription("Every role")
          .execute(async (ctx) => {
            const roles = await ctx.guild.roles.fetchAll()
            await ctx.info(roles.map((role) => role.name).join("\n"))
          }),
      ),
  )
```

Call `setGuildOnly()` before `addSubcommand()`, so that the handlers know that `ctx.guild` exists. This command creates `/role add` and `/role list all`.

## Context menus

These commands appear in the menu of a right click. `ctx.target` is the user or the message.

```ts
// src/commands/avatar.ts
import { GlyriaUserCommand } from "@glyria/bot"

export default new GlyriaUserCommand()
  .setName("Show avatar")
  .execute(async (ctx) => {
    await ctx.reply(ctx.target.avatarUrl())
  })
```

```ts
// src/commands/countWords.ts
import { GlyriaMessageCommand } from "@glyria/bot"

export default new GlyriaMessageCommand()
  .setName("Count words")
  .execute(async (ctx) => {
    const words = ctx.target.content.split(/\s+/).filter(Boolean)
    await ctx.info(`${words.length} words`, { ephemeral: true })
  })
```

## Guards

A guard refuses a use and tells the user why. Your handler does not run.

| Method | Effect |
|---|---|
| `setGuildOnly()` | Only in servers. `ctx.guild` and `ctx.member` always exist |
| `requirePermissions([...])` | The user needs these permissions in the channel. Refuses direct messages |
| `requireBotPermissions([...])` | The bot needs these permissions in the channel |
| `setOwnerOnly()` | Only the owner of the application, or its team |
| `setCooldown(...)` | Makes users wait between two uses |

Guards work on commands, subcommands and [components](components.md).

`setDefaultPermissions()` is different. Discord then hides the command from other members, and each server can change that. `requirePermissions()` is checked at each use and nobody can change it.

`setLocations()`, `setInstallationTypes()` and `setNsfw()` choose where the command exists.

## Cooldowns

A duration is a number of milliseconds, or a text such as `"30s"`, `"5m"`, `"2h"` or `"1d"`.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("daily")
  .setDescription("Claim your daily reward")
  .setCooldown({ user: "1d", guild: "5s" })
  .execute(async (ctx) => {
    await ctx.success("Here is your reward.")
  })
```

`setCooldown("10s")` is the same as `setCooldown({ user: "10s" })`. The targets are `user`, `guild` and `global`. Cooldowns are kept in the [store](store.md), so a restart does not reset them.

A cooldown of a command is shared by its subcommands, unless they have their own.

## Translations

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("hello")
  .setNameLocalizations({ fr: "bonjour" })
  .setDescription("Say hello")
  .setDescriptionLocalizations({ fr: "Dire bonjour" })
  .execute(async (ctx) => {
    await ctx.reply(ctx.locale === "fr" ? "Bonjour !" : "Hello!")
  })
```
