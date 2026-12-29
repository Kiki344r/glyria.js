---
title: glyria deploy
description: Register your commands with Discord.
order: 5
---

```bash
npm run deploy
npx glyria deploy --guild 123456789012345678
npx glyria deploy --dry-run
```

It compares your commands with the ones Discord has, and sends them only if something changed. It prints what is new (`+`), changed (`~`) and removed (`-`).

## Options

| Flag | Effect |
|---|---|
| `--guild <id>` | Registers in one server instead of everywhere |
| `--dry-run` | Prints the changes without sending them |

A server ID is copied from Discord with Developer Mode on.

## Removals

Commands that no file of `src/commands/` defines are removed, with the permissions that servers set for them. In a terminal, it asks before. In a script or a CI, it does not ask.

## Limits

Discord accepts 100 slash commands, 15 user commands and 15 message commands. Group commands as [subcommands](../guide/commands.md#subcommands) when you need more.

## Where it runs

It reads `TOKEN` from the environment or `.env`, and only loads `src/commands/`. Without `glyria.config.ts`, such as in a production image, it reads the build in `dist/`.
