---
title: glyria dev
description: Start the bot and restart it on every save.
order: 2
---

```bash
npm run dev
```

- The bot restarts when a file of `src/`, `glyria.config.ts` or `.env` changes.
- The connection to Discord stays open while the bot restarts.
- After a crash or an error in a file, it waits for your next change.
- It does not check types. Your editor and [`glyria build`](build.md) do.
- Press Ctrl+C to stop the bot and take it offline. Press it again to force the exit.

Do not run it in a folder where `glyria start` runs. See [restarts](../guide/restarts.md).
