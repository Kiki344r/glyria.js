---
title: Cache
description: Keep guilds, channels and members in memory. Optional.
---

A Glyria bot starts without a cache. Add this module when your bot reads the same data often.

## Add it

```ts
import { defineGlyriaConfig } from "@glyria/bot"
import { memoryCache } from "@glyria/cache"

export default defineGlyriaConfig({
  cache: memoryCache({ guilds: true, channels: true }),
})
```

## Options

| Name | Type | Default | Description |
|---|---|---|---|
| `guilds` | `boolean` | `true` | Keep guilds |
| `channels` | `boolean` | `true` | Keep channels |
| `members` | `boolean` | `false` | Keep members, which uses the most memory |

## Write your own

Implement `CacheAdapter` and pass it as `cache`.
