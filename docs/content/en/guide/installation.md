---
title: Installation
description: Create a project, add your token and start the bot.
order: 1
---

## Create the project

You need Node.js 22 or later.

```bash
npm install @glyria/bot
npx glyria init
```

## Add your token

Copy the token from the Discord developer portal into `.env`.

```bash
TOKEN=your_bot_token
```

## Start the bot

```bash
npx glyria deploy
npx glyria dev
```

`glyria deploy` registers the commands. `glyria dev` starts the bot and restarts it on every save.

Next, write your first [command](commands.md).
