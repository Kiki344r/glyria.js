---
title: Installation et premier bot
description: Créer un projet, coller son token et démarrer un bot.
---

## Prérequis

- Node.js 22 ou plus récent.
- Un token de bot, sur la page Bot du [portail développeur](https://discord.com/developers/applications).

Glyria.js 2 est en développement. Il est publié sous le tag `v2-dev` de npm.

## Créer un projet

```bash
npx @glyria/bot@v2-dev init my-bot
cd my-bot
npm install
```

## Ajouter le token

`glyria init` crée un fichier `.env`. Collez le token après `TOKEN=`.

```bash
TOKEN=paste_your_token_here
```

Ne commitez jamais ce fichier. Le `.gitignore` du projet l'exclut déjà.

## Enregistrer les commandes

```bash
npm run deploy
```

Discord doit connaître vos commandes pour les proposer. Relancez cette commande à chaque ajout, suppression ou changement de définition. La fin de la sortie donne un lien qui ajoute le bot à un serveur.

## Démarrer le bot

```bash
npm run dev
```

Le bot redémarre à chaque sauvegarde. Tapez `/ping` dans votre serveur.

## La configuration

```ts
// glyria.config.ts
import { defineGlyriaConfig } from "@glyria/bot"

export default defineGlyriaConfig({
  // Events your bot receives. Commands and components need none.
  intents: ["Guilds"],
  presence: { activity: { type: "watching", name: "your server" } },
})
```

Voir [toutes les options](../configuration/glyria-config.md).

## Une première commande

```ts
// src/commands/hello.ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("hello")
  .setDescription("Say hello")
  .addUserOption((option) => option.setName("user").setDescription("Who to greet").setRequired())
  .execute(async (ctx) => {
    await ctx.success(`Hello ${ctx.options.user}!`)
  })
```

Lancez `npm run deploy`, et `/hello` apparaît dans Discord. Ensuite : les [commandes](commands.md).
