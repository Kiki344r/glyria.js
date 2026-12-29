---
title: glyria.config.ts
description: Toutes les options d'un bot, et ses variables d'environnement.
---

`glyria.config.ts` est à la racine du projet. Il a un export par défaut.

```ts
// glyria.config.ts
import { defineGlyriaConfig, FileStore } from "@glyria/bot"
import { MemoryCache } from "@glyria/cache"

export default defineGlyriaConfig({
  intents: ["Guilds", "GuildMessages"],
  presence: { status: "online", activity: { type: "custom", name: "Ready to help" } },
  cache: new MemoryCache(),
  store: new FileStore("data/store.jsonl"),
  theme: { successColor: "#57F287", errorColor: "#ED4245", primaryColor: "#5865F2" },
})
```

Toutes les options sont facultatives. Un champ inconnu bloque le démarrage avec une suggestion.

## intents

Les [groupes d'événements](../guide/events.md#intents) que le bot reçoit. Vide par défaut, ce qui suffit pour les commandes et les composants.

## presence

Le statut (`online`, `idle`, `dnd`, `invisible`) et l'activité affichés au démarrage. Les types d'activité sont `playing`, `streaming`, `listening`, `watching`, `custom` et `competing`. Changez-la ensuite avec `client.setPresence()`.

## cache

Aucun par défaut. Voir le [module de cache](../modules/cache.md).

## store

Un fichier dans `.glyria/` par défaut. Voir le [store](../guide/store.md).

## theme

Couleurs de `ctx.success()`, `ctx.error()`, et de `ctx.info()` avec `ctx.loading()`.

## Variables d'environnement

| Variable | Usage |
|---|---|
| `TOKEN` | Token du bot. Obligatoire. Sans le mot `Bot` |
| `GLYRIA_BINARY` | Chemin de l'exécutable, quand le paquet de votre plateforme n'est pas utilisé |

`.env` est lu au démarrage. Une variable déjà définie garde sa valeur.

## tsconfig.json

`glyria build` utilise le `tsconfig.json` du projet. Gardez `"include": ["glyria.config.ts", "src"]`. Les alias de chemins (`paths`) ne sont pas pris en charge : Node.js ne les connaît pas. Importez vos fichiers avec un chemin relatif qui finit par `.js`, comme `../utils/format.js`.
