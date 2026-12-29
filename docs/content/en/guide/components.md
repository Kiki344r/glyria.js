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

`setFields` gives the type of each field of the form. The keys are the `customId` of the fields.

```ts
// src/components/feedback.ts
import { GlyriaComponent } from "@glyria/bot"

export default new GlyriaComponent()
  .setId("feedback/:topic")
  .setType("modal")
  .setFields({ message: "textInput", email: "textInput?", screenshots: "fileUpload" })
  .execute(async (ctx) => {
    const { message, email, screenshots } = ctx.fields
    console.log(ctx.params.topic, message, email, screenshots.map((file) => file.url))
    await ctx.success("Thank you!", { ephemeral: true })
  })
```

```ts
// src/commands/feedback.ts
import { fileUpload, GlyriaCommand, label, modal, textInput } from "@glyria/bot"
import feedback from "../components/feedback.js"

export default new GlyriaCommand()
  .setName("feedback")
  .setDescription("Send your opinion")
  .execute(async (ctx) => {
    await ctx.showModal(
      modal(
        { customId: feedback.customId({ topic: "bot" }), title: "Feedback" },
        label({ label: "Message" }, textInput({ customId: "message", style: "paragraph" })),
        label({ label: "Email" }, textInput({ customId: "email", required: false })),
        label({ label: "Screenshots" }, fileUpload({ customId: "screenshots", maxValues: 3 })),
      ),
    )
  })
```

A field type is `textInput`, `stringSelect`, `userSelect`, `roleSelect`, `mentionableSelect`, `channelSelect`, `fileUpload`, `radioGroup`, `checkboxGroup`, `checkbox` or `colorPicker`. Add `?` to a text input, a radio group or a color picker with `required: false`.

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
