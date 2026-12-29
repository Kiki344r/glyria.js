---
title: Cache
description: An optional in-memory cache for guilds, channels, members and messages.
---

A bot has no cache by default. It starts faster and uses less memory. Commands and components work without it.

Add a cache when you need the state before a change (`previous`), lists without a request, or very frequent reads.

## Install

```bash
npm install @glyria/cache@v2-dev
```

```ts
// glyria.config.ts
import { defineGlyriaConfig } from "@glyria/bot"
import { MemoryCache } from "@glyria/cache"

export default defineGlyriaConfig({
  intents: ["Guilds", "GuildMessages", "MessageContent"],
  cache: new MemoryCache({ limits: { message: 5000, user: 0 } }),
})
```

The events fill it. A kind is only kept when your intents keep it up to date.

## Limits

| Kind | Default limit |
|---|---|
| `message` | 1,000 |
| `user` | 10,000 |
| `member` | 10,000 |
| `guild`, `channel`, `role` | No limit |

When a kind is full, the object added first is removed. `0` keeps none of a kind, `Infinity` removes the limit.

## Read it

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("messageDelete").execute(({ previous }) => {
  if (previous) console.log(`Deleted: ${previous.content}`)
})
```

See [reading data](../guide/data.md) for `cache.get()` and `cache.list()`.

## Restarts

The cache is in the memory of the bot, so it starts empty. After a [restart without disconnecting](../guide/restarts.md), Discord does not send the servers again: the cache fills as events arrive.

## Your own cache

Implement the [`Cache`](../reference/interfaces/Cache.md) interface. Every method is asynchronous, so the cache can live in another process. Test it against [`SlowCache`](../guide/testing.md).
