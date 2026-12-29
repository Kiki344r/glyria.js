---
title: glyria init
description: Create a bot project.
order: 1
---

```bash
npx @glyria/bot@v2-dev init my-bot
```

Without a name, the project is created in the current folder.

## Prettier and ESLint

In a terminal, it asks whether to set up each tool. The default answer is no. With a flag, nothing is asked and only the named tools are set up:

```bash
npx @glyria/bot@v2-dev init my-bot --prettier --eslint
```

| Flag | Adds |
|---|---|
| `--prettier` | `.prettierrc` and the script `npm run format` |
| `--eslint` | `eslint.config.js` and the script `npm run lint`. It also reports a forgotten `await`, such as in front of `ctx.reply()` |

In a script or a CI, nothing is asked and only the flags count. A tool the project already configures is not asked for.

## What it creates

- `glyria.config.ts` and `tsconfig.json`
- `src/commands/ping.ts`, `src/components/pingAgain.ts` and `src/events/guildCreate.ts`
- `.env` and `.env.example`
- `package.json` with the scripts `dev`, `deploy`, `build` and `start`
- `.gitignore`

It never overwrites a file of the template or the configuration of a tool: nothing is created when one exists. An existing `package.json` gets the missing entries and `"type": "module"`. An existing `.gitignore` gets the missing lines. An existing `.env` is kept.
