---
title: Store
description: Garder des données entre les redémarrages, avec expiration au besoin.
---

Les variables sont perdues quand le bot redémarre. Le store, non. Glyria s'en sert pour les délais, les confirmations et les pages.

## L'utiliser

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("count")
  .setDescription("Count your uses")
  .execute(async (ctx) => {
    const key = `count:${ctx.user.id}`
    const count = ((await ctx.store.get<number>(key)) ?? 0) + 1
    await ctx.store.set(key, count)
    await ctx.info(`${count} times`)
  })
```

Hors d'une commande, utilisez `client.store`.

| Méthode | Rôle |
|---|---|
| `get(key)` | Lit une valeur |
| `set(key, value, { ttl })` | Écrit une valeur. `ttl` est en millisecondes |
| `setIfAbsent(key, value, { ttl })` | Écrit seulement si la clé est libre. Atomique |
| `take(key)` | Lit et supprime. Atomique |
| `delete(key)` | Supprime une valeur |
| `keys(prefix)` | Liste les clés |

Les valeurs doivent être convertibles en JSON. Les clés qui commencent par `glyria:` appartiennent à Glyria.

## Où il est

Par défaut, le bot le garde dans `.glyria/store.jsonl`, dans le dossier du projet. Un seul processus peut utiliser le fichier. Conservez ce dossier entre les déploiements, et ne le commitez jamais.

```ts
import { defineGlyriaConfig, FileStore } from "@glyria/bot"

export default defineGlyriaConfig({
  store: new FileStore("data/store.jsonl"),
})
```

`MemoryStore` oublie tout à l'arrêt du bot. Pour une base de données, implémentez l'interface [`Store`](../reference/interfaces/Store.md) et passez-la en `store`. `setIfAbsent` et `take` doivent être atomiques.
