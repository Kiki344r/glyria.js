---
title: Cache
description: Un cache en mémoire optionnel pour les serveurs, salons, membres et messages.
---

Un bot n'a pas de cache par défaut. Il démarre plus vite et consomme moins de mémoire. Les commandes et les composants fonctionnent sans.

Ajoutez un cache quand il vous faut l'état avant un changement (`previous`), des listes sans requête, ou des lectures très fréquentes.

## Installer

```bash
npm install @glyria/cache@v2-dev
```

```ts
// glyria.config.ts
import { defineGlyriaConfig } from "@glyria/bot"
import { MemoryCache } from "@glyria/cache"

export default defineGlyriaConfig({
  intents: ["Guilds", "GuildMessages", "MessageContent"],
  cache: new MemoryCache({ limits: { message: 5000, user: 0 } }),
})
```

Les événements le remplissent. Un type n'est gardé que si vos intents le tiennent à jour.

## Limites

| Type | Limite par défaut |
|---|---|
| `message` | 1 000 |
| `user` | 10 000 |
| `member` | 10 000 |
| `guild`, `channel`, `role` | Aucune |

Quand un type est plein, l'objet ajouté en premier est retiré. `0` n'en garde aucun, `Infinity` enlève la limite.

## Le lire

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("messageDelete").execute(({ previous }) => {
  if (previous) console.log(`Deleted: ${previous.content}`)
})
```

Voir [lire des données](../guide/data.md) pour `cache.get()` et `cache.list()`.

## Redémarrages

Le cache est dans la mémoire du bot, il repart donc vide. Après un [redémarrage sans déconnexion](../guide/restarts.md), Discord ne renvoie pas les serveurs : le cache se remplit au fil des événements.

## Votre propre cache

Implémentez l'interface [`Cache`](../reference/interfaces/Cache.md). Toutes les méthodes sont asynchrones, le cache peut donc vivre dans un autre processus. Testez avec [`SlowCache`](../guide/testing.md).
