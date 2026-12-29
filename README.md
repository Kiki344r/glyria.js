# Glyria.js

A TypeScript framework for Discord bots. One package, commands typed from their definition, and restarts that keep the bot online.

> Version 2 is in development, published under the `v2-dev` tag.

## Start

Requires Node.js 22 or newer and a bot token from the [Developer Portal](https://discord.com/developers/applications).

```bash
npx @glyria/bot@v2-dev init my-bot
cd my-bot
npm install
# paste the token in .env
npm run deploy
npm run dev
```

## A command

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

## Packages

| Package           | Use                                    |
| ----------------- | -------------------------------------- |
| `@glyria/bot`     | The framework and the `glyria` command |
| `@glyria/cache`   | Optional in-memory cache               |
| `@glyria/testing` | Fakes to test a bot without Discord    |

## Documentation

[js.glyria.app](https://js.glyria.app). Every page also exists in Markdown, listed in `llms.txt`.

## License

Apache-2.0
