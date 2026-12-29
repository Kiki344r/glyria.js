---
title: glyria init
description: Créer un projet de bot.
---

```bash
npx @glyria/bot@v2-dev init my-bot
```

Sans nom, le projet est créé dans le dossier courant.

## Prettier et ESLint

Dans un terminal, il demande s'il faut installer chaque outil. La réponse par défaut est non. Avec une option, rien n'est demandé et seuls les outils nommés sont installés :

```bash
npx @glyria/bot@v2-dev init my-bot --prettier --eslint
```

| Option | Ajoute |
|---|---|
| `--prettier` | `.prettierrc` et le script `npm run format` |
| `--eslint` | `eslint.config.js` et le script `npm run lint`. Il signale aussi un `await` oublié, par exemple devant `ctx.reply()` |

Dans un script ou une CI, rien n'est demandé et seules les options comptent. Un outil déjà configuré dans le projet n'est pas proposé.

## Ce qu'il crée

- `glyria.config.ts` et `tsconfig.json`
- `src/commands/ping.ts`, `src/components/pingAgain.ts` et `src/events/guildCreate.ts`
- `.env` et `.env.example`
- `package.json` avec les scripts `dev`, `deploy`, `build` et `start`
- `.gitignore`

Il n'écrase jamais un fichier du modèle ni la configuration d'un outil : rien n'est créé quand l'un d'eux existe. Un `package.json` existant reçoit les entrées manquantes et `"type": "module"`. Un `.gitignore` existant reçoit les lignes manquantes. Un `.env` existant est conservé.
