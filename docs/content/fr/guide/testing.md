---
title: Tester un bot
description: Exécuter ses commandes sans Discord, avec des faux.
---

`@glyria/testing` remplace Discord. Ni token ni réseau.

```bash
npm install -D @glyria/testing@v2-dev vitest
```

## Tester une commande

```ts
// src/commands/ping.ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ping")
  .setDescription("Check that the bot is alive")
  .execute(async (ctx) => {
    await ctx.reply("Pong!")
  })
```

```ts
// test/ping.test.ts
import { GlyriaBot } from "@glyria/bot"
import { FakeGateway, fakeCommandInteraction, fakeMessage, FakeRest } from "@glyria/testing"
import { expect, test } from "vitest"
import ping from "../src/commands/ping.js"

test("/ping answers Pong", async () => {
  const gateway = new FakeGateway()
  // Discord sends the new message back to the bot.
  const rest = new FakeRest().on("POST", "/interactions/:id/:token/callback", () => ({
    resource: { message: fakeMessage() },
  }))
  const bot = new GlyriaBot({ config: {}, handlers: [ping], gateway, rest, token: "token" })
  await bot.start()

  await gateway.emit("INTERACTION_CREATE", fakeCommandInteraction("ping"))
  // Waits for the running handlers.
  await bot.stop()

  expect(rest.requests[0]?.body).toMatchObject({ data: { content: "Pong!" } })
})
```

`GlyriaBot` est ce que font tourner les commandes `glyria`. Donnez-lui les fonctions à tester.

## Les faux

- `FakeGateway` envoie des événements avec `emit(name, data)`. `name` est le nom utilisé par Discord, comme `MESSAGE_CREATE`.
- `FakeRest` enregistre chaque requête dans `requests`. Une requête sans réponse prévue échoue, et l'erreur dit quel `on()` ajouter.
- `SlowCache` est un cache qui répond en retard et renvoie des copies. Il trouve le code qui attend un cache immédiat.
- `fakeCommandInteraction`, `fakeButtonInteraction`, `fakeMessage`, `fakeGuild`, `fakeMember`… fabriquent les données de Discord. `fakeIds` contient leurs ID.
