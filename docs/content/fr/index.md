---
title: Documentation
description: Guides et référence de Glyria.js, le framework TypeScript pour bots Discord.
order: 0
---

Glyria.js est un framework TypeScript pour créer des bots Discord. Vous installez un seul paquet, `@glyria/bot`.

## Commencer

- [Installation et premier bot](guide/installation.md)
- [Commandes](guide/commands.md)
- [Répondre](guide/replying.md)
- [Composants](guide/components.md)
- [Événements et intents](guide/events.md)
- [Référence de l'API](reference/index.md)

## La forme d'un projet

Un bot n'a pas de fichier d'entrée. Glyria charge ces fichiers :

| Chemin | Contenu |
|---|---|
| `glyria.config.ts` | Intents, présence, cache, store, thème |
| `src/commands/` | Une commande par fichier, en export par défaut |
| `src/events/` | Un écouteur d'événement par fichier, en export par défaut |
| `src/components/` | Un bouton, un menu ou un formulaire par fichier, en export par défaut |

Les dossiers peuvent contenir des sous-dossiers.

## Pour les assistants IA

Chaque page existe aussi en Markdown : ajoutez `.md` à son adresse. `llms.txt` liste les pages, et `llms-full.txt` les contient toutes.
