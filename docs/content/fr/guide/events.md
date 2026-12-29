---
title: Événements et intents
description: Écouter les événements de Discord, et demander les intents qui les envoient.
---

## Écouter un événement

Chaque fichier de `src/events/` exporte un écouteur. Plusieurs fichiers peuvent écouter le même événement.

```ts
// src/events/welcome.ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("guildMemberAdd").execute(async ({ member }) => {
  await member.send("Welcome!")
})
```

La fonction reçoit le contenu de l'événement, le `shardId` et le `client`. `setOnce()` s'arrête après le premier événement.

## Intents

Un intent est un groupe d'événements que votre bot demande. Listez-les dans [la configuration](../configuration/glyria-config.md). Les commandes et les composants n'en demandent aucun.

```ts
import { defineGlyriaConfig } from "@glyria/bot"

export default defineGlyriaConfig({
  intents: ["Guilds", "GuildMembers", "GuildMessages", "MessageContent"],
})
```

Quand un écouteur a besoin d'un intent manquant, Glyria affiche un avertissement avec son nom.

| Événements | Intent |
|---|---|
| `guildCreate`, `guildUpdate`, rôles, salons | `Guilds` |
| `guildMemberAdd`, `guildMemberUpdate`, `guildMemberRemove` | `GuildMembers` |
| `messageCreate`, `messageUpdate`, `messageDelete` | `GuildMessages`, `DirectMessages` |
| `messageReactionAdd` | `GuildMessageReactions`, `DirectMessageReactions` |
| `voiceStateUpdate` | `GuildVoiceStates` |

`GuildMembers`, `GuildPresences` et `MessageContent` doivent aussi être activés sur la page Bot du portail développeur. Sans `MessageContent`, le texte des messages est vide, sauf pour les messages du bot, les messages privés, les mentions du bot et les commandes de message.

La liste de tous les événements est sur [`GlyriaClient`](../reference/classes/GlyriaClient.md).

## Ready

`ready` part à chaque démarrage du bot, même après un redémarrage qui a gardé la connexion à Discord. `shardReady` ne part que quand Discord ouvre une nouvelle session.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("ready").execute(({ user }) => {
  console.log(`${user.username} is ready`)
})
```

## À savoir

- Discord peut envoyer un événement deux fois, ou jamais. Écrivez des fonctions qui le supportent.
- Chaque serveur arrive en `guildCreate` au début d'une session. Vérifiez `joined` pour savoir que le bot a été ajouté.
- `previous` contient l'état avant un changement, seulement quand un [cache](../modules/cache.md) l'avait.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent()
  .setName("messageUpdate")
  .execute(({ message, previous }) => {
    if (previous && previous.content !== message.content) {
      console.log(`${previous.content} became ${message.content}`)
    }
  })
```

## Événements bruts

`raw` reçoit chaque événement exactement comme Discord l'envoie, y compris ceux que Glyria ne connaît pas encore.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("raw").execute(({ name, data }) => {
  console.log(name, data)
})
```
