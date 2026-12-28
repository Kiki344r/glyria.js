---
title: Installation
description: Créer un projet, ajouter le token et lancer le bot.
---

## Créer le projet

Il faut Node.js 22 ou plus récent.

```bash
npm install @glyria/bot
npx glyria init
```

## Ajouter le token

Copiez le token du portail développeur Discord dans `.env`.

```bash
TOKEN=votre_token
```

## Lancer le bot

```bash
npx glyria deploy
npx glyria dev
```

`glyria deploy` enregistre les commandes. `glyria dev` lance le bot et le redémarre à chaque sauvegarde.

Écrivez ensuite votre première [commande](commands.md).
