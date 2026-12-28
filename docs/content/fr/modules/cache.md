---
title: Cache
description: Garder guilds, salons et membres en mémoire. Facultatif.
---

Un bot Glyria démarre sans cache. Ajoutez ce module quand votre bot relit souvent les mêmes données.

## L'ajouter

```ts
import { defineGlyriaConfig } from "@glyria/bot"
import { memoryCache } from "@glyria/cache"

export default defineGlyriaConfig({
  cache: memoryCache({ guilds: true, channels: true }),
})
```

## Options

| Nom | Type | Défaut | Description |
|---|---|---|---|
| `guilds` | `boolean` | `true` | Garde les guilds |
| `channels` | `boolean` | `true` | Garde les salons |
| `members` | `boolean` | `false` | Garde les membres, ce qui consomme le plus de mémoire |

## Écrire le vôtre

Implémentez `CacheAdapter` et passez-le dans `cache`.
