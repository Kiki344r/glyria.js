---
title: Raw API access
description: Use any endpoint, event or gateway command that Glyria does not cover.
order: 13
---

You are never blocked by something Glyria does not cover yet.

## REST

`ctx.api` and `client.api` call any endpoint. The token, the rate limits and the retries are handled. A refusal throws a `RestError`.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("invites")
  .setDescription("Count the invites")
  .setGuildOnly()
  .requirePermissions(["ManageGuild"])
  .execute(async (ctx) => {
    const invites = await ctx.api.request<unknown[]>({
      method: "GET",
      path: `/guilds/${ctx.guildId}/invites`,
    })
    await ctx.info(`${invites.length} invites`)
  })
```

The path has no version. `query`, `body`, `files` and `reason` are also accepted, see [`RestRequest`](../reference/interfaces/RestRequest.md). For the types of the answers, add the package `discord-api-types`.

## Data of an object

Every structure keeps the data of Discord in `raw`. `ctx.interaction` is the interaction as Discord sent it.

## Events

The [`raw` event](events.md#raw-events) receives everything.

## Gateway commands

```ts
import { GatewayOpcodes, GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("guildCreate").execute(async ({ client, guild }) => {
  await client.sendCommand(client.shardIdOf(guild.id), {
    op: GatewayOpcodes.RequestGuildMembers,
    d: { guild_id: guild.id, query: "", limit: 0 },
  })
})
```

The answer arrives in `guildMembersChunk`. Asking for every member needs the `GuildMembers` intent.
