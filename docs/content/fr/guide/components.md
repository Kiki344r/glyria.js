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

- `setFields` liste ce que voit l'utilisateur. `ctx.fields` contient une valeur par `customId`, avec son type.
- `execute` s'exécute à l'envoi du formulaire.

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

### L'ouvrir depuis un bouton

Donnez le `customId()` du formulaire à un bouton ou à un élément de menu. Un clic ouvre le formulaire, sans rien écrire d'autre.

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

Les permissions du formulaire sont vérifiées avant son ouverture. Son cooldown démarre à l'envoi. Un composant de type bouton avec le même ID s'exécute à la place de l'ouverture.

### L'ouvrir depuis une commande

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

Pour un formulaire qui dépend de données, par exemple déjà rempli, donnez à `ctx.showModal()` un formulaire créé avec `modal()`.

### Valeurs des champs

| Champ | Valeur dans `ctx.fields` |
|---|---|
| `textInput`, `radioGroup` | `string` |
| `colorPicker` | `number` |
| `checkbox` | `boolean` |
| `stringSelect`, `checkboxGroup` | `string[]` |
| `userSelect`, `roleSelect`, `mentionableSelect`, `channelSelect` | Liste d'utilisateurs, de rôles ou de salons |
| `fileUpload` | Liste de fichiers |

Avec `required: false`, un champ texte, un groupe radio ou un sélecteur de couleur peut aussi être `undefined`. Les autres donnent une liste vide.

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
