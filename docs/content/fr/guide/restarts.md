---
title: Redémarrer sans se déconnecter
description: Ce que signifient SIGINT, SIGTERM et les 60 secondes.
---

La connexion à Discord vit à côté de votre bot, dans un processus séparé que Glyria lance. Vous n'installez et ne démarrez rien. Grâce à lui, le bot peut redémarrer pendant que la connexion reste ouverte.

## Signaux

| Comment le bot s'arrête | Connexion à Discord | Le bot apparaît |
|---|---|---|
| `SIGINT` (Ctrl+C) avec `glyria start` | Fermée | Hors ligne tout de suite |
| Ctrl+C ou `SIGTERM` avec `glyria dev` | Fermée | Hors ligne tout de suite |
| `SIGTERM` avec `glyria start` | Gardée 60 secondes | En ligne |
| Erreur non attrapée avec `glyria start` (code de sortie 1) | Gardée 60 secondes | En ligne |

Un nouveau `glyria start` dans les 60 secondes reprend la connexion. Après 60 secondes sans bot, la connexion se ferme seule.

Avec `glyria dev`, la connexion reste ouverte tant que la commande tourne, même pendant que vous corrigez une erreur de syntaxe.

## Pendant l'absence du bot

- Au plus 1 000 événements et 30 secondes d'événements sont gardés. Les plus anciens sont jetés en premier.
- Les interactions de plus de 3 secondes sont jetées, car Discord n'accepte plus de réponse.
- Quand des événements ont été perdus, le bot affiche combien.
- Les fonctions en cours ont 10 secondes pour finir avant que le bot parte.

## Un dossier par bot

La connexion appartient au dossier du projet, liens symboliques résolus.

- Un nouveau déploiement doit tourner dans le même dossier pour retrouver la connexion ouverte.
- Un seul bot par dossier.
- Ne lancez jamais `glyria dev` et `glyria start` en même temps dans le même dossier.

## Votre état

Les variables sont perdues au redémarrage. Utilisez le [store](store.md) pour ce qui doit rester. Les confirmations et les pages continuent de fonctionner. Un [cache mémoire](../modules/cache.md) repart vide.

## Quand la connexion est coupée quand même

Redémarrer un conteneur ou la machine la coupe. Le bot se reconnecte alors, comme à un démarrage normal. Voir le [déploiement](deploying.md) pour les gestionnaires de processus.
