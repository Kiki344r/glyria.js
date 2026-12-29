---
title: Erreurs
description: Ce qui se passe quand quelque chose échoue, et comment le gérer.
---

## Dans une commande ou un composant

Quand une fonction lève une erreur, l'utilisateur voit « Something went wrong. Try again later. ». Aucun détail de votre code n'est montré. L'erreur va à l'événement `error`, ou dans la console quand personne ne l'écoute.

```ts
// src/events/error.ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("error").execute(({ error, source, event }) => {
  console.error(source, event, error)
})
```

L'erreur d'une fonction est une `HandlerError`. Son champ `handler` nomme ce qui a échoué, et `cause` est ce qui a été levé.

Pour expliquer le problème à l'utilisateur, répondez au lieu de lever une erreur :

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

## Requêtes refusées

Discord refuse une requête avec une `RestError`. Elle a un `status`, un `code` et les champs refusés dans `fields`.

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

## Les erreurs qui arrêtent le bot

Discord ferme la connexion pour de bon avec une `GatewayFatalError` : mauvais token, intents invalides, intent privilégié non activé, ou trop de serveurs pour un seul shard. Le message dit quoi corriger, et le processus s'arrête.

## Au démarrage

Glyria charge tous les fichiers, puis signale tous les problèmes ensemble, avec le fichier de chacun. Les définitions des commandes sont vérifiées contre les limites de Discord avant `glyria deploy`.
