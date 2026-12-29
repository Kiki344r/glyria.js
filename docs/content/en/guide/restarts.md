---
title: Restarts without disconnecting
description: What SIGINT, SIGTERM and the 60 seconds mean.
order: 10
---

The connection to Discord lives next to your bot, in a separate process that Glyria starts. You install and launch nothing. Because of it, the bot can restart while the connection stays open.

## Signals

| How the bot stops | Connection to Discord | Bot appears |
|---|---|---|
| `SIGINT` (Ctrl+C) with `glyria start` | Closed | Offline at once |
| Ctrl+C or `SIGTERM` with `glyria dev` | Closed | Offline at once |
| `SIGTERM` with `glyria start` | Kept for 60 seconds | Online |
| Uncaught error with `glyria start` (exit code 1) | Kept for 60 seconds | Online |

A new `glyria start` within 60 seconds takes the connection back. After 60 seconds without a bot, the connection closes by itself.

With `glyria dev`, the connection stays open as long as the command runs, also while you fix a syntax error.

## While the bot is away

- At most 1,000 events and 30 seconds of events are kept. The oldest are dropped first.
- Interactions older than 3 seconds are dropped, because Discord no longer accepts an answer.
- When events were lost, the bot prints how many.
- Running handlers get 10 seconds to finish before the bot leaves.

## One folder per bot

The connection belongs to the project folder, resolved through symbolic links.

- A new deployment must run in the same folder to find the open connection.
- Run one bot per folder.
- Never run `glyria dev` and `glyria start` in the same folder at the same time.

## Your state

Variables are lost on restart. Use the [store](store.md) for what must stay. Confirmations and pages keep working. A [memory cache](../modules/cache.md) starts empty.

## When the connection is cut anyway

Restarting a container or the machine cuts it. The bot then connects again, which is a normal start. See [deploying](deploying.md) for process managers.
