---
title: Store
description: Keep data between restarts, with an expiration if needed.
order: 8
---

Variables are lost when the bot restarts. The store is not. Glyria uses it for cooldowns, confirmations and pages.

## Use it

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("count")
  .setDescription("Count your uses")
  .execute(async (ctx) => {
    const key = `count:${ctx.user.id}`
    const count = ((await ctx.store.get<number>(key)) ?? 0) + 1
    await ctx.store.set(key, count)
    await ctx.info(`${count} times`)
  })
```

Outside of a command, use `client.store`.

| Method | What it does |
|---|---|
| `get(key)` | Reads a value |
| `set(key, value, { ttl })` | Writes a value. `ttl` is in milliseconds |
| `setIfAbsent(key, value, { ttl })` | Writes only if the key is free. Atomic |
| `take(key)` | Reads and removes. Atomic |
| `delete(key)` | Removes a value |
| `keys(prefix)` | Lists keys |

Values must be serializable to JSON. Keys that start with `glyria:` belong to Glyria.

## Where it is

By default the bot keeps it in `.glyria/store.jsonl`, in the project folder. One process only can use the file. Keep this folder between deployments, and never commit it.

```ts
import { defineGlyriaConfig, FileStore } from "@glyria/bot"

export default defineGlyriaConfig({
  store: new FileStore("data/store.jsonl"),
})
```

`MemoryStore` forgets everything when the bot stops. To use a database, implement the [`Store`](../reference/interfaces/Store.md) interface and give it as `store`. `setIfAbsent` and `take` must be atomic.
