---
title: Lire des données
description: Lire les serveurs, salons et membres dans le cache ou chez Discord.
---

## Deux chemins, jamais mélangés

- `cache.get(id)` lit seulement le cache. Il renvoie `undefined` quand l'objet n'y est pas, donc toujours sans [module de cache](../modules/cache.md).
- `fetch(id)` appelle seulement Discord.

Aucun ne bascule vers l'autre. Toutes les lectures sont asynchrones.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("owner")
  .setDescription("Who owns this server")
  .setGuildOnly()
  .execute(async (ctx) => {
    const cached = await ctx.client.guilds.cache.get(ctx.guildId)
    const guild = cached ?? (await ctx.client.guilds.fetch(ctx.guildId))
    await ctx.info(`Owner: <@${guild.ownerId}>`)
  })
```

`cache.list()` ne renvoie que ce qui est en cache. Ce n'est pas la liste complète de Discord. Il n'existe pas de compteur de serveurs comme `client.guilds.size`.

## Sans lire

`ctx.guild` et `ctx.channel` sont des références : elles connaissent un ID et peuvent agir tout de suite. Appelez `fetch()` pour lire le nom et les réglages.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("announce")
  .setDescription("Announce in this channel")
  .setGuildOnly()
  .execute(async (ctx) => {
    await ctx.channel.send("Hello everyone")
    const channels = await ctx.guild.channels.fetchAll()
    await ctx.info(`${channels.length} channels`, { ephemeral: true })
  })
```

| Depuis | Managers |
|---|---|
| `client` | `guilds`, `channels`, `users`, `webhooks` |
| Un serveur | `members`, `roles`, `channels` |
| Un salon | `messages` |

## Ce qu'une interaction contient déjà

Une commande vous donne l'utilisateur, le membre, ses permissions, l'ID du serveur et les objets choisis en option. Aucun ne demande de requête.

## Salons

`client.channels.fetch()` renvoie n'importe quel type de salon. Précisez-le avant de l'utiliser.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("ready").execute(async ({ client }) => {
  const channel = await client.channels.fetch("123456789012345678")
  if (channel.isSendable()) await channel.send("I am back")
})
```

Un salon que le bot ne peut pas voir arrive masqué, avec `obfuscated` à `true`.
