---
title: Glyria.js
description: Un framework TypeScript pour bots Discord, qui reste simple quand votre bot grandit.
---

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ping")
  .setDescription("Vérifie que le bot répond")
  .execute(async (ctx) => {
    await ctx.success("Pong !")
  })
```

## Pour commencer

- [Installation](guide/installation.md) : créer un projet et le lancer
- [Commandes](guide/commands.md) : options, réponses et déploiement
- [Cache](modules/cache.md) : ajouter un cache quand il devient utile

## Chercher une référence

- `GlyriaClient` connecte votre bot à Discord
- `GlyriaCommand` définit une commande slash
- [glyria deploy](cli/deploy.md) enregistre vos commandes
