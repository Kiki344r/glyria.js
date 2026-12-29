---
title: Replying
description: Answer with ctx, styled replies, loading, confirmation, pages and the automatic wait.
order: 3
---

`ctx` picks the right call to Discord by itself. Commands and components share these methods.

## Methods

| Method | What it does |
|---|---|
| `ctx.reply(message)` | Sends a message |
| `ctx.success(text)`, `ctx.error(text)`, `ctx.info(text)` | Sends a colored card |
| `ctx.loading(text)` | Sends a message that the next one replaces |
| `ctx.edit(changes)` | Edits the last message sent by `ctx` |
| `ctx.delete()` | Deletes the last message sent by `ctx` |
| `ctx.followUp(message)` | Sends another message, without replacing a loading one |
| `ctx.defer({ ephemeral })` | Shows that the bot is thinking |
| `ctx.update(changes)` | Edits the message of a component |
| `ctx.showModal(modal)` | Opens a form |
| `ctx.confirm(question)` | Asks with two buttons |
| `ctx.paginate(pages)` | Sends pages with buttons |

Every method that sends or edits a message returns it.

## Plain and styled replies

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("status")
  .setDescription("Show the status")
  .execute(async (ctx) => {
    await ctx.reply({ content: "Only you see this", ephemeral: true })
    await ctx.success("Saved")
    await ctx.error("Not found", { ephemeral: true })
    await ctx.info("Nothing new")
  })
```

The colors come from `theme` in [the configuration](../configuration/glyria-config.md). Styled replies accept `ephemeral`, `components`, `files`, `allowedMentions` and `silent`.

## Loading

The next `reply()`, `success()`, `error()`, `info()` or `loading()` replaces the loading message.

```ts
import { GlyriaCommand } from "@glyria/bot"
import { setTimeout as sleep } from "node:timers/promises"

export default new GlyriaCommand()
  .setName("backup")
  .setDescription("Back up the data")
  .execute(async (ctx) => {
    await ctx.loading("Backing up…")
    await sleep(5_000)
    await ctx.success("Done")
  })
```

## Automatic defer

Discord gives 3 seconds to answer. When your handler has sent nothing after 2 seconds, Glyria tells Discord to wait. Your next `reply()` still works.

- On a command, Discord shows "thinking". Everyone sees it.
- On a component, nothing is shown.

Call `ctx.defer({ ephemeral: true })` before slow work when the answer is private.

`ctx.showModal()` must be the first answer. After 2 seconds of work, or after `reply()` or `defer()`, it fails. Open the modal first, and do slow work when it is submitted.

A command that ends without any answer shows an error to the user. Glyria prints a warning.

## Confirmation

`ctx.confirm()` sends the question and returns. The answer goes to `onConfirm()` of the same command or component. This works even if the bot restarts in between.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("reset")
  .setDescription("Delete a score")
  .addUserOption((option) => option.setName("user").setDescription("Whose").setRequired())
  .execute(async (ctx) => {
    await ctx.confirm(`Delete the score of ${ctx.options.user}?`, { danger: true })
  })
  .onConfirm(async (ctx) => {
    const { user } = ctx.options
    await ctx.store.delete(`score:${user.id}`)
    await ctx.success("Score deleted")
  })
```

- `onConfirm` receives what the user gave at first: `options`, `target`, `params`, `values` or `fields`.
- Only the user who was asked can answer, once.
- The next answer, such as `ctx.success()`, replaces the question.
- Guards are checked again. Cooldowns are not started again.
- `ctx.confirm()` cannot be called inside `onConfirm()`.

Options: `confirmLabel`, `cancelLabel`, `cancelledText`, `danger`, `ephemeral` and `timeout` (15 minutes by default).

## Pages

```ts
import { embed, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("help")
  .setDescription("Show the help")
  .execute(async (ctx) => {
    await ctx.paginate(
      ["First page", { embeds: [embed({ title: "Second page" })] }, { content: "Third page" }],
      { ephemeral: true, timeout: "10m" },
    )
  })
```

A page is a text or a message. It cannot have files: use links. The buttons work for 1 hour by default, even after a restart. Only the user of the command can use them.
