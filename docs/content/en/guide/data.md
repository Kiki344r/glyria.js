---
title: Reading data
description: Read guilds, channels and members from the cache or from Discord.
order: 7
---

## Two ways, never mixed

- `cache.get(id)` only reads the cache. It returns `undefined` when the object is not there, so always without a [cache module](../modules/cache.md).
- `fetch(id)` only calls Discord.

Neither falls back to the other. All reads are asynchronous.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("owner")
  .setDescription("Who owns this server")
  .setGuildOnly()
  .execute(async (ctx) => {
    const cached = await ctx.client.guilds.cache.get(ctx.guildId)
    const guild = cached ?? (await ctx.client.guilds.fetch(ctx.guildId))
    await ctx.info(`Owner: <@${guild.ownerId}>`)
  })
```

`cache.list()` returns only what is cached. It is not the complete list of Discord. There is no guild count such as `client.guilds.size`.

## Without reading

`ctx.guild` and `ctx.channel` are references: they know an ID and can act at once. Call `fetch()` to read the name and settings.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("announce")
  .setDescription("Announce in this channel")
  .setGuildOnly()
  .execute(async (ctx) => {
    await ctx.channel.send("Hello everyone")
    const channels = await ctx.guild.channels.fetchAll()
    await ctx.info(`${channels.length} channels`, { ephemeral: true })
  })
```

| From | Managers |
|---|---|
| `client` | `guilds`, `channels`, `users`, `webhooks` |
| A guild | `members`, `roles`, `channels` |
| A channel | `messages` |

## What an interaction already contains

A command gives you the user, the member, its permissions, the server ID and the objects chosen in options. None of them needs a request.

## Channels

`client.channels.fetch()` returns any kind of channel. Narrow it before using it.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("ready").execute(async ({ client }) => {
  const channel = await client.channels.fetch("123456789012345678")
  if (channel.isSendable()) await channel.send("I am back")
})
```

A channel the bot cannot see arrives hidden, with `obfuscated` set to `true`.
