---
title: Components
description: Buttons, select menus, modals and parameters in custom IDs.
order: 4
---

A component has two parts:

1. What the user sees, made with `button()`, `stringSelect()`, `modal()`…
2. What happens, a `GlyriaComponent` in `src/components/`.

The `customId` links them.

## Buttons

```ts
// src/components/closeTicket.ts
import { GlyriaComponent } from "@glyria/bot"

export default new GlyriaComponent()
  .setId("ticket/:id/close")
  .setType("button")
  .execute(async (ctx) => {
    await ctx.update({ content: `Ticket ${ctx.params.id} closed`, components: [] })
  })
```

```ts
// src/commands/ticket.ts
import { actionRow, button, GlyriaCommand } from "@glyria/bot"
import closeTicket from "../components/closeTicket.js"

export default new GlyriaCommand()
  .setName("ticket")
  .setDescription("Open a ticket")
  .execute(async (ctx) => {
    await ctx.reply({
      content: "Your ticket is open",
      components: [
        actionRow(
          button({ customId: closeTicket.customId({ id: "42" }), label: "Close", style: "danger" }),
          button({ style: "link", url: "https://js.glyria.app", label: "Help" }),
        ),
      ],
    })
  })
```

A component that sends nothing is fine: Glyria tells Discord that it worked. `ctx.reply()` sends a new message. `ctx.update()` edits the message of the component.

## Parameters of a custom ID

- A part of the ID that starts with `:` is a parameter, read in `ctx.params`.
- `customId({ id: "42" })` builds the ID. A missing parameter does not compile.
- A custom ID has 100 characters at most. Keep larger data in the [store](store.md) and put its key in the ID.
- A fixed part wins over a parameter: `ticket/new` is chosen before `ticket/:id`.
- IDs that start with `glyria/` are reserved.

Anyone who sees a message can click it. Add a [guard](commands.md#guards) when only some users may.

## Select menus

`setType` takes the name of the function that makes the component. A select menu gives `ctx.values`.

```ts
// src/components/roles.ts
import { GlyriaComponent } from "@glyria/bot"

export default new GlyriaComponent()
  .setId("roles")
  .setType("stringSelect")
  .setGuildOnly()
  .execute(async (ctx) => {
    await ctx.reply({ content: `You chose ${ctx.values.join(", ")}`, ephemeral: true })
  })
```

```ts
// src/commands/roles.ts
import { actionRow, GlyriaCommand, stringSelect } from "@glyria/bot"
import roles from "../components/roles.js"

export default new GlyriaCommand()
  .setName("roles")
  .setDescription("Choose your roles")
  .execute(async (ctx) => {
    await ctx.reply({
      components: [
        actionRow(
          stringSelect({
            customId: roles.customId(),
            placeholder: "Your games",
            maxValues: 2,
            options: [
              { label: "Chess", value: "chess", emoji: "♟️" },
              { label: "Draughts", value: "draughts" },
            ],
          }),
        ),
      ],
    })
  })
```

| Function and type | `ctx.values` |
|---|---|
| `stringSelect` | `string` |
| `userSelect` | `User` |
| `roleSelect` | `Role` |
| `mentionableSelect` | `User` or `Role` |
| `channelSelect` | `AnyChannel` |

A select menu takes a whole action row.

## Modals

- `setFields` lists what the user sees. `ctx.fields` has one value for each `customId`, with its type.
- `execute` runs when the form is sent.

```ts
// src/components/feedback.ts
import { fileUpload, GlyriaComponent, label, textInput } from "@glyria/bot"

export default new GlyriaComponent()
  .setId("feedback/:topic")
  .setType("modal")
  .setTitle("Feedback")
  .setFields([
    label({ label: "Message" }, textInput({ customId: "message", style: "paragraph" })),
    label({ label: "Email" }, textInput({ customId: "email", required: false })),
    label({ label: "Screenshots" }, fileUpload({ customId: "screenshots", maxValues: 3 })),
  ])
  .execute(async (ctx) => {
    const { message, email, screenshots } = ctx.fields
    console.log(ctx.params.topic, message, email, screenshots.map((file) => file.url))
    await ctx.success("Thank you!", { ephemeral: true })
  })
```

### Open it from a button

Give the `customId()` of the modal to a button or a menu item. A click opens the form, with nothing else to write.

```ts
// src/commands/help.ts
import { actionRow, button, GlyriaCommand } from "@glyria/bot"
import feedback from "../components/feedback.js"

export default new GlyriaCommand()
  .setName("help")
  .setDescription("Get help")
  .execute(async (ctx) => {
    await ctx.reply({
      content: "Something to say?",
      components: [
        actionRow(button({ customId: feedback.customId({ topic: "bot" }), label: "Send feedback" })),
      ],
    })
  })
```

The permissions of the modal are checked before it opens. Its cooldown starts when the form is sent. A button component with the same ID runs instead of opening the form.

### Open it from a command

```ts
// src/commands/feedback.ts
import { GlyriaCommand } from "@glyria/bot"
import feedback from "../components/feedback.js"

export default new GlyriaCommand()
  .setName("feedback")
  .setDescription("Send your opinion")
  .execute(async (ctx) => {
    await ctx.showModal(feedback.modal({ topic: "bot" }))
  })
```

For a form that depends on data, such as one already filled in, give `ctx.showModal()` a form made with `modal()`.

### Values of the fields

| Field | Value in `ctx.fields` |
|---|---|
| `textInput`, `radioGroup` | `string` |
| `colorPicker` | `number` |
| `checkbox` | `boolean` |
| `stringSelect`, `checkboxGroup` | `string[]` |
| `userSelect`, `roleSelect`, `mentionableSelect`, `channelSelect` | List of users, roles or channels |
| `fileUpload` | List of files |

With `required: false`, a text input, a radio group or a color picker can also be `undefined`. The others give an empty list.

A modal has 1 to 5 labels and text displays. It must be the first answer, see [automatic defer](replying.md#automatic-defer).

## Menu items

`menuItem()` goes in an `overflowMenu()`. Its component has the type `menuItem`.

```ts
// src/components/kick.ts
import { GlyriaComponent } from "@glyria/bot"

export default new GlyriaComponent()
  .setId("kick/:userId")
  .setType("menuItem")
  .setGuildOnly()
  .requirePermissions(["KickMembers"])
  .execute(async (ctx) => {
    await ctx.guild.members.kick(ctx.params.userId)
    await ctx.success("Kicked", { ephemeral: true })
  })
```

## Confirmation in a component

Components have `onConfirm()` too. See [confirmation](replying.md#confirmation).
