---
title: Documentation
description: Guides and reference of Glyria.js, the TypeScript framework for Discord bots.
order: 0
---

Glyria.js is a TypeScript framework for Discord bots. You install one package, `@glyria/bot`.

## Start here

- [Installation and first bot](guide/installation.md)
- [Commands](guide/commands.md)
- [Replying](guide/replying.md)
- [Components](guide/components.md)
- [Events and intents](guide/events.md)
- [API reference](reference/index.md)

## How a project looks

A bot has no entry file. Glyria loads these files:

| Path | Content |
|---|---|
| `glyria.config.ts` | Intents, presence, cache, store, theme |
| `src/commands/` | One command per file, as default export |
| `src/events/` | One event listener per file, as default export |
| `src/components/` | One button, select menu or modal handler per file, as default export |

Folders can contain subfolders.

## For AI assistants

Every page also exists in Markdown: add `.md` to its address. `llms.txt` lists the pages, and `llms-full.txt` contains all of them.
