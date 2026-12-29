---
title: Events and intents
description: Listen to Discord events, and ask for the intents that deliver them.
order: 6
---

## Listen to an event

Each file of `src/events/` exports one listener. Several files can listen to the same event.

```ts
// src/events/welcome.ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("guildMemberAdd").execute(async ({ member }) => {
  await member.send("Welcome!")
})
```

The handler receives the content of the event, the `shardId` and the `client`. `setOnce()` stops after the first event.

## Intents

An intent is a group of events your bot asks for. List them in [the configuration](../configuration/glyria-config.md). Commands and components need none.

```ts
import { defineGlyriaConfig } from "@glyria/bot"

export default defineGlyriaConfig({
  intents: ["Guilds", "GuildMembers", "GuildMessages", "MessageContent"],
})
```

When a listener needs an intent that is missing, Glyria prints a warning with its name.

| Events | Intent |
|---|---|
| `guildCreate`, `guildUpdate`, roles, channels | `Guilds` |
| `guildMemberAdd`, `guildMemberUpdate`, `guildMemberRemove` | `GuildMembers` |
| `messageCreate`, `messageUpdate`, `messageDelete` | `GuildMessages`, `DirectMessages` |
| `messageReactionAdd` | `GuildMessageReactions`, `DirectMessageReactions` |
| `voiceStateUpdate` | `GuildVoiceStates` |

`GuildMembers`, `GuildPresences` and `MessageContent` must also be enabled on the Bot page of the Developer Portal. Without `MessageContent`, the text of messages is empty, except for the bot's own messages, direct messages, mentions of the bot and message commands.

The list of every event is on [`GlyriaClient`](../reference/classes/GlyriaClient.md).

## Ready

`ready` is sent each time the bot starts, even after a restart that kept the connection to Discord. `shardReady` is only sent when Discord opens a new session.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("ready").execute(({ user }) => {
  console.log(`${user.username} is ready`)
})
```

## Things to know

- Discord can send an event twice, or never. Write handlers that accept it.
- Every server is sent as `guildCreate` when a session starts. Check `joined` to know that the bot was added.
- `previous` holds the state before a change, only when a [cache](../modules/cache.md) had it.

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

## Raw events

`raw` receives every event exactly as Discord sent it, also the ones Glyria does not know yet.

```ts
import { GlyriaEvent } from "@glyria/bot"

export default new GlyriaEvent().setName("raw").execute(({ name, data }) => {
  console.log(name, data)
})
```
