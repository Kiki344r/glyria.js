---
title: Testing a bot
description: Run your commands without Discord, with fakes.
order: 11
---

`@glyria/testing` replaces Discord. No token and no network are needed.

```bash
npm install -D @glyria/testing@v2-dev vitest
```

## Test a command

```ts
// src/commands/ping.ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ping")
  .setDescription("Check that the bot is alive")
  .execute(async (ctx) => {
    await ctx.reply("Pong!")
  })
```

```ts
// test/ping.test.ts
import { GlyriaBot } from "@glyria/bot"
import { FakeGateway, fakeCommandInteraction, fakeMessage, FakeRest } from "@glyria/testing"
import { expect, test } from "vitest"
import ping from "../src/commands/ping.js"

test("/ping answers Pong", async () => {
  const gateway = new FakeGateway()
  // Discord sends the new message back to the bot.
  const rest = new FakeRest().on("POST", "/interactions/:id/:token/callback", () => ({
    resource: { message: fakeMessage() },
  }))
  const bot = new GlyriaBot({ config: {}, handlers: [ping], gateway, rest, token: "token" })
  await bot.start()

  await gateway.emit("INTERACTION_CREATE", fakeCommandInteraction("ping"))
  // Waits for the running handlers.
  await bot.stop()

  expect(rest.requests[0]?.body).toMatchObject({ data: { content: "Pong!" } })
})
```

`GlyriaBot` is what the `glyria` commands run. Give it the handlers you want to test.

## The fakes

- `FakeGateway` sends events with `emit(name, data)`. `name` is the name used by Discord, such as `MESSAGE_CREATE`.
- `FakeRest` records every request in `requests`. A request without an answer fails, and the error says which `on()` to add.
- `SlowCache` is a cache that answers late and returns copies. It finds code that expects an immediate cache.
- `fakeCommandInteraction`, `fakeButtonInteraction`, `fakeMessage`, `fakeGuild`, `fakeMember`… build the data of Discord. `fakeIds` holds their IDs.
