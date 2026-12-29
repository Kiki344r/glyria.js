---
title: Composants
description: Boutons, menus de sélection, formulaires et paramètres des ID personnalisés.
---

Un composant a deux parties :

1. Ce que voit l'utilisateur, fait avec `button()`, `stringSelect()`, `modal()`…
2. Ce qui se passe, un `GlyriaComponent` dans `src/components/`.

Le `customId` les relie.

## Boutons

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

Un composant qui n'envoie rien, ce n'est pas un problème : Glyria dit à Discord que ça a marché. `ctx.reply()` envoie un nouveau message. `ctx.update()` modifie le message du composant.

## Paramètres d'un ID

- Une partie de l'ID qui commence par `:` est un paramètre, lu dans `ctx.params`.
- `customId({ id: "42" })` construit l'ID. Un paramètre manquant ne compile pas.
- Un ID personnalisé fait 100 caractères au plus. Gardez les données plus grosses dans le [store](store.md) et mettez leur clé dans l'ID.
- Une partie fixe l'emporte sur un paramètre : `ticket/new` passe avant `ticket/:id`.
- Les ID qui commencent par `glyria/` sont réservés.

Toute personne qui voit un message peut cliquer. Ajoutez une [garde](commands.md#gardes) quand seuls certains en ont le droit.

## Menus de sélection

`setType` prend le nom de la fonction qui fabrique le composant. Un menu de sélection donne `ctx.values`.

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

| Fonction et type | `ctx.values` |
|---|---|
| `stringSelect` | `string` |
| `userSelect` | `User` |
| `roleSelect` | `Role` |
| `mentionableSelect` | `User` ou `Role` |
| `channelSelect` | `AnyChannel` |

Un menu de sélection occupe une rangée entière.

## Formulaires (modals)

`setFields` donne le type de chaque champ du formulaire. Les clés sont les `customId` des champs.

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

Le type d'un champ est `textInput`, `stringSelect`, `userSelect`, `roleSelect`, `mentionableSelect`, `channelSelect`, `fileUpload`, `radioGroup`, `checkboxGroup`, `checkbox` ou `colorPicker`. Ajoutez `?` à un champ texte, un groupe radio ou un sélecteur de couleur avec `required: false`.

Un formulaire contient 1 à 5 libellés et textes. Il doit être la première réponse, voir [l'attente automatique](replying.md#attente-automatique).

## Éléments de menu

`menuItem()` se place dans un `overflowMenu()`. Son composant a le type `menuItem`.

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

## Confirmation dans un composant

Les composants ont aussi `onConfirm()`. Voir la [confirmation](replying.md#confirmation).
