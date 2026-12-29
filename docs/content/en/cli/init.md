---
title: glyria init
description: Create a bot project.
order: 1
---

```bash
npx @glyria/bot@v2-dev init my-bot
```

Without a name, the project is created in the current folder.

## What it creates

- `glyria.config.ts` and `tsconfig.json`
- `src/commands/ping.ts`, `src/components/pingAgain.ts` and `src/events/guildCreate.ts`
- `.env` and `.env.example`
- `package.json` with the scripts `dev`, `deploy`, `build` and `start`
- `.gitignore`

It never overwrites a file of the template: nothing is created when one exists. An existing `package.json` gets the missing entries and `"type": "module"`. An existing `.gitignore` gets the missing lines. An existing `.env` is kept.
