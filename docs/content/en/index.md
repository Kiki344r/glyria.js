---
title: Glyria.js
description: A TypeScript framework for Discord bots that stays simple as your bot grows.
---

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ping")
  .setDescription("Check that the bot is alive")
  .execute(async (ctx) => {
    await ctx.success("Pong!")
  })
```

## Start here

- [Installation](guide/installation.md): create a project and start it
- [Commands](guide/commands.md): options, replies and deployment
- [Cache](modules/cache.md): add a cache when you need one

## Look something up

- `GlyriaClient` connects your bot to Discord
- `GlyriaCommand` defines a slash command
- [glyria deploy](cli/deploy.md) registers your commands
