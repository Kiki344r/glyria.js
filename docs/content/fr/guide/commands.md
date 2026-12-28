---
title: Commandes
description: Définir une commande slash, lire ses options et répondre.
---

## Définir une commande

Chaque fichier de `src/commands/` exporte une `GlyriaCommand`.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ban")
  .setDescription("Bannir un membre")
  .addUserOption((option) => option.setName("user").setDescription("Qui bannir").setRequired(true))
  .addStringOption((option) => option.setName("reason").setDescription("Pourquoi"))
  .execute(async (ctx) => {
    const { user, reason } = ctx.options
    await ctx.success(`${user.username} a été banni : ${reason ?? "aucune raison"}`)
  })
```

## Lire les options

Le type des options vient de la définition. Voir `CommandOptions`.

| Option | Type dans `ctx.options` |
|---|---|
| Texte obligatoire | `string` |
| Texte facultatif | `string \| undefined` |
| Utilisateur obligatoire | `User` |

## Déployer

Discord ne connaît vos commandes qu'après [glyria deploy](../cli/deploy.md).
