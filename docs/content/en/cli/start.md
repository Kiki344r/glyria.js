---
title: glyria start
description: Start the compiled bot, in production.
order: 4
---

```bash
npm run build
npm run start
```

It runs the files of `dist/`, and reads `.env` in the project folder.

## Stopping

- `SIGINT` (Ctrl+C) takes the bot offline.
- `SIGTERM` keeps the connection to Discord for 60 seconds, so the next start takes it back.
- An uncaught error exits with code 1 and keeps the connection too.

Running handlers get 10 seconds to finish. A second signal forces the exit.

See [restarts](../guide/restarts.md) and [deploying](../guide/deploying.md).
