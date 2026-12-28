---
title: Commands
description: Define a slash command, read its options and reply.
order: 2
---

## Define a command

Each file in `src/commands/` exports one `GlyriaCommand`.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ban")
  .setDescription("Ban a member")
  .addUserOption((option) => option.setName("user").setDescription("Who to ban").setRequired(true))
  .addStringOption((option) => option.setName("reason").setDescription("Why"))
  .execute(async (ctx) => {
    const { user, reason } = ctx.options
    await ctx.success(`${user.username} was banned: ${reason ?? "no reason given"}`)
  })
```

## Read options

Option types come from the definition. See `CommandOptions`.

| Option | Type in `ctx.options` |
|---|---|
| Required string | `string` |
| Optional string | `string \| undefined` |
| Required user | `User` |

## Deploy

Discord only knows your commands after you run [glyria deploy](../cli/deploy.md).
