---
title: glyria deploy
description: Enregistrer ses commandes auprès de Discord.
---

```bash
npm run deploy
npx glyria deploy --guild 123456789012345678
npx glyria deploy --dry-run
```

Il compare vos commandes à celles de Discord, et ne les envoie que si quelque chose a changé. Il affiche ce qui est nouveau (`+`), modifié (`~`) et retiré (`-`).

## Options

| Option | Effet |
|---|---|
| `--guild <id>` | Enregistre sur un seul serveur au lieu de partout |
| `--dry-run` | Affiche les changements sans les envoyer |

Un ID de serveur se copie depuis Discord avec le mode développeur activé.

## Suppressions

Les commandes qu'aucun fichier de `src/commands/` ne définit sont retirées, avec les permissions que les serveurs leur avaient données. Dans un terminal, il demande avant. Dans un script ou une CI, il ne demande pas.

## Limites

Discord accepte 100 commandes slash, 15 commandes utilisateur et 15 commandes de message. Au-delà, regroupez-les en [sous-commandes](../guide/commands.md#sous-commandes).

## Où le lancer

Il lit `TOKEN` dans l'environnement ou `.env`, et ne charge que `src/commands/`. Sans `glyria.config.ts`, comme dans une image de production, il lit la compilation de `dist/`.
