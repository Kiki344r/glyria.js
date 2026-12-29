---
title: glyria.config.ts
description: Every option of a bot, and its environment variables.
---

`glyria.config.ts` is at the root of the project. It has a default export.

```ts
// glyria.config.ts
import { defineGlyriaConfig, FileStore } from "@glyria/bot"
import { MemoryCache } from "@glyria/cache"

export default defineGlyriaConfig({
  intents: ["Guilds", "GuildMessages"],
  presence: { status: "online", activity: { type: "custom", name: "Ready to help" } },
  cache: new MemoryCache(),
  store: new FileStore("data/store.jsonl"),
  theme: { successColor: "#57F287", errorColor: "#ED4245", primaryColor: "#5865F2" },
})
```

Every option can be omitted. An unknown field stops the start with a suggestion.

## intents

The [groups of events](../guide/events.md#intents) the bot receives. Empty by default, which is enough for commands and components.

## presence

The status (`online`, `idle`, `dnd`, `invisible`) and the activity shown at start. The activity types are `playing`, `streaming`, `listening`, `watching`, `custom` and `competing`. Change it later with `client.setPresence()`.

## cache

None by default. See the [cache module](../modules/cache.md).

## store

A file in `.glyria/` by default. See the [store](../guide/store.md).

## theme

Colors of `ctx.success()`, `ctx.error()`, and `ctx.info()` with `ctx.loading()`.

## Environment variables

| Variable | Use |
|---|---|
| `TOKEN` | Bot token. Required. Without the word `Bot` |
| `GLYRIA_BINARY` | Path of the executable, when the package of your platform is not used |

`.env` is read at start. A variable already set keeps its value.

## tsconfig.json

`glyria build` uses the `tsconfig.json` of the project. Keep `"include": ["glyria.config.ts", "src"]`. Path aliases (`paths`) are not supported: Node.js does not know them. Import your files with a relative path that ends in `.js`, such as `../utils/format.js`.
