---
title: glyria init
description: Créer un projet de bot.
---

```bash
npx @glyria/bot@v2-dev init my-bot
```

Sans nom, le projet est créé dans le dossier courant.

## Ce qu'il crée

- `glyria.config.ts` et `tsconfig.json`
- `src/commands/ping.ts`, `src/components/pingAgain.ts` et `src/events/guildCreate.ts`
- `.env` et `.env.example`
- `package.json` avec les scripts `dev`, `deploy`, `build` et `start`
- `.gitignore`

Il n'écrase jamais un fichier du modèle : rien n'est créé quand l'un d'eux existe. Un `package.json` existant reçoit les entrées manquantes et `"type": "module"`. Un `.gitignore` existant reçoit les lignes manquantes. Un `.env` existant est conservé.
