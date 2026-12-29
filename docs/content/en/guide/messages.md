---
title: Message builders
description: Embeds, layout components, files and mentions.
order: 5
---

The builders are plain functions. They go as they are in `components`, `embeds` or `ctx.showModal()`. When a limit of Discord is not respected, the message is not sent and the error says what to fix.

## Embeds

```ts
import { embed, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("server")
  .setDescription("Show the server")
  .setGuildOnly()
  .execute(async (ctx) => {
    const guild = await ctx.guild.fetch()
    await ctx.reply({
      embeds: [
        embed({
          title: guild.name,
          color: "#5865F2",
          fields: [{ name: "Members", value: `${guild.memberCount ?? "?"}`, inline: true }],
          timestamp: new Date(),
        }),
      ],
    })
  })
```

## Layout components

A message made of layout components cannot have `content`, `embeds`, polls or stickers.

```ts
import {
  actionRow,
  button,
  collapsible,
  container,
  GlyriaCommand,
  mediaGallery,
  section,
  separator,
  textDisplay,
  thumbnail,
} from "@glyria/bot"

export default new GlyriaCommand()
  .setName("news")
  .setDescription("Show the news")
  .execute(async (ctx) => {
    await ctx.reply({
      components: [
        container(
          { accentColor: "#5865F2" },
          textDisplay("# News"),
          section(
            { accessory: thumbnail({ url: "https://example.com/logo.png" }) },
            textDisplay("Version 2 is here."),
          ),
          separator({ spacing: "large" }),
          mediaGallery({ url: "https://example.com/map.png", description: "The new map" }),
          collapsible({ label: "Fixes", components: [textDisplay("Cows no longer stack.")] }),
          actionRow(button({ style: "link", url: "https://example.com", label: "Read more" })),
        ),
      ],
    })
  })
```

| Function | Shows |
|---|---|
| `container` | A box around other components |
| `textDisplay` | Markdown text |
| `section` | Text with a button, a thumbnail or a menu beside it |
| `separator` | Space, with a line by default |
| `mediaGallery` | Images and videos |
| `file` | A file sent with the message |
| `collapsible` | Parts that users open and close |
| `actionRow` | Buttons, or one select menu |

## Files

A file comes from a path or from data. Use `attachment://<name>` to show it in an embed or a component. Never use a path written by a user: they could read any file.

```ts
import { file, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("report")
  .setDescription("Send a report")
  .execute(async (ctx) => {
    await ctx.reply({
      components: [file({ url: "attachment://report.json" })],
      files: [{ name: "report.json", data: JSON.stringify({ ok: true }) }],
    })
  })
```

## Mentions

By default a message only notifies the users it mentions. `@everyone`, `@here` and roles stay silent.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("match")
  .setDescription("Announce a match")
  .setGuildOnly()
  .addRoleOption((option) => option.setName("role").setDescription("Players").setRequired())
  .execute(async (ctx) => {
    const { role } = ctx.options
    await ctx.reply({ content: `${role} A match starts!`, allowedMentions: { roles: [role.id] } })
  })
```

`allowedMentions: false` notifies nobody.
