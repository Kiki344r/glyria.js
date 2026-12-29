---
title: Installation and first bot
description: Create a project, paste your token and start a bot.
order: 1
---

## Requirements

- Node.js 22 or newer.
- A bot token, from the Bot page of the [Developer Portal](https://discord.com/developers/applications).

Glyria.js 2 is in development. It is published under the `v2-dev` tag of npm.

## Create a project

```bash
npx @glyria/bot@v2-dev init my-bot
cd my-bot
npm install
```

## Add your token

`glyria init` creates a `.env` file. Paste the token after `TOKEN=`.

```bash
TOKEN=paste_your_token_here
```

Never commit this file. The `.gitignore` of the project already lists it.

## Register the commands

```bash
npm run deploy
```

Discord must know your commands before users see them. Run it again each time you add, remove or change the definition of a command. The end of the output gives a link that adds the bot to a server.

## Start the bot

```bash
npm run dev
```

The bot restarts on every save. Type `/ping` in your server.

## The configuration

```ts
// glyria.config.ts
import { defineGlyriaConfig } from "@glyria/bot"

export default defineGlyriaConfig({
  // Events your bot receives. Commands and components need none.
  intents: ["Guilds"],
  presence: { activity: { type: "watching", name: "your server" } },
})
```

See [every option](../configuration/glyria-config.md).

## A first command

```ts
// src/commands/hello.ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("hello")
  .setDescription("Say hello")
  .addUserOption((option) => option.setName("user").setDescription("Who to greet").setRequired())
  .execute(async (ctx) => {
    await ctx.success(`Hello ${ctx.options.user}!`)
  })
```

Run `npm run deploy`, and `/hello` appears in Discord. Next: [commands](commands.md).
