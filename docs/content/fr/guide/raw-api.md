---
title: Accès brut à l'API
description: Utiliser tout endpoint, événement ou commande gateway que Glyria ne couvre pas.
---

Vous n'êtes jamais bloqué par ce que Glyria ne couvre pas encore.

## REST

`ctx.api` et `client.api` appellent n'importe quel endpoint. Le token, les limites de débit et les nouvelles tentatives sont gérés. Un refus lève une `RestError`.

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

Le chemin n'a pas de version. `query`, `body`, `files` et `reason` sont aussi acceptés, voir [`RestRequest`](../reference/interfaces/RestRequest.md). Pour les types des réponses, ajoutez le paquet `discord-api-types`.

## Données d'un objet

Chaque structure garde les données de Discord dans `raw`. `ctx.interaction` est l'interaction telle que Discord l'a envoyée.

## Événements

L'événement [`raw`](events.md#evenements-bruts) reçoit tout.

## Commandes du gateway

```ts
import { GatewayOpcodes, GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("guildCreate").execute(async ({ client, guild }) => {
  await client.sendCommand(client.shardIdOf(guild.id), {
    op: GatewayOpcodes.RequestGuildMembers,
    d: { guild_id: guild.id, query: "", limit: 0 },
  })
})
```

La réponse arrive dans `guildMembersChunk`. Demander tous les membres exige l'intent `GuildMembers`.
