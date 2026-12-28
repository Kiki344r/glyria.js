---
title: glyria.config.ts
description: The configuration file at the root of your project.
---

Export the result of `defineGlyriaConfig()`.

```ts
import { defineGlyriaConfig } from "@glyria/bot"

export default defineGlyriaConfig({
  theme: { successColor: "#57F287" },
})
```

## Fields

| Name | Type | Description |
|---|---|---|
| `cache` | `CacheAdapter` | Cache used by the client. None by default |
| `theme` | `object` | Colors used by styled replies |
