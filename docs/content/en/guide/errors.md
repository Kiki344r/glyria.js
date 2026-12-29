---
title: Errors
description: What happens when something fails, and how to handle it.
order: 9
---

## In a command or a component

When a handler throws, the user sees "Something went wrong. Try again later.". No detail of your code is shown. The error goes to the `error` event, or to the console when nobody listens.

```ts
// src/events/error.ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("error").execute(({ error, source, event }) => {
  console.error(source, event, error)
})
```

The error of a handler is a `HandlerError`. Its `handler` names what failed, and `cause` is what was thrown.

To tell the user what is wrong, answer instead of throwing:

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("profile")
  .setDescription("Show a profile")
  .addUserOption((option) => option.setName("user").setDescription("Who").setRequired())
  .execute(async (ctx) => {
    const member = ctx.memberOf(ctx.options.user)
    if (!member) return ctx.error("This user is not in the server.", { ephemeral: true })
    await ctx.info(member.displayName)
  })
```

## Refused requests

Discord refuses a request with a `RestError`. It has a `status`, a `code` and the refused `fields`.

```ts
import { GlyriaCommand, RestError } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("warn")
  .setDescription("Warn a user")
  .addUserOption((option) => option.setName("user").setDescription("Who").setRequired())
  .execute(async (ctx) => {
    try {
      await ctx.options.user.send("This is a warning.")
    } catch (error) {
      // 50007: the user refuses direct messages.
      if (error instanceof RestError && error.code === 50007) {
        return ctx.error("This user refuses direct messages.")
      }
      throw error
    }
    await ctx.success("Warned")
  })
```

## Errors that stop the bot

Discord closes the connection for good with a `GatewayFatalError`: wrong token, invalid intents, a privileged intent that is not enabled, or too many servers for one shard. The message says what to fix, and the process exits.

## At start

Glyria loads every file, then reports all the problems together, with the file of each one. Command definitions are checked against the limits of Discord before `glyria deploy`.
