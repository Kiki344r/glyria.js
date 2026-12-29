---
title: Commandes
description: Commandes slash, options, sous-commandes, menus contextuels, gardes et délais.
---

Chaque fichier de `src/commands/` exporte une commande en export par défaut. Après un changement de définition, lancez [`glyria deploy`](../cli/deploy.md).

## Options

Le type de `ctx.options` vient des options que vous ajoutez.

```ts
// src/commands/ban.ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ban")
  .setDescription("Ban a member")
  .setGuildOnly()
  .requirePermissions(["BanMembers"])
  .requireBotPermissions(["BanMembers"])
  .addUserOption((option) => option.setName("user").setDescription("Who to ban").setRequired())
  .addStringOption((option) => option.setName("reason").setDescription("Why"))
  .execute(async (ctx) => {
    // user: User, reason: string | undefined
    const { user, reason } = ctx.options
    await ctx.guild.members.ban(user.id, reason)
    await ctx.success(`${user} was banned.`)
  })
```

Une option est facultative tant que vous n'appelez pas `setRequired()`. Placez les options obligatoires en premier.

| Méthode | Type dans `ctx.options` |
|---|---|
| `addStringOption` | `string` |
| `addIntegerOption`, `addNumberOption` | `number` |
| `addBooleanOption` | `boolean` |
| `addUserOption` | `User` |
| `addChannelOption` | `AnyChannel`, ou plus précis avec `setChannelTypes` |
| `addRoleOption` | `Role` |
| `addMentionableOption` | `User` ou `Role` |
| `addAttachmentOption` | `Attachment` |

`ctx.memberOf(user)` donne le membre derrière une option utilisateur. Il renvoie `undefined` quand l'utilisateur n'est pas sur le serveur.

## Limites d'une option

```ts
import { ChannelType, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("post")
  .setDescription("Post a message")
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("Where")
      .setChannelTypes([ChannelType.GuildText])
      .setRequired(),
  )
  .addStringOption((option) =>
    option.setName("text").setDescription("What").setMinLength(1).setMaxLength(500).setRequired(),
  )
  .addIntegerOption((option) =>
    option.setName("copies").setDescription("How many").setMinValue(1).setMaxValue(3),
  )
  .addAttachmentOption((option) =>
    option.setName("image").setDescription("Picture").setFileTypes(["image"]),
  )
  .execute(async (ctx) => {
    const { channel, text, copies = 1, image } = ctx.options
    for (let copy = 0; copy < copies; copy++) {
      await channel.send(image ? `${text}\n${image.url}` : text)
    }
    await ctx.success("Posted", { ephemeral: true })
  })
```

## Choix

Les choix deviennent le type de l'option.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("play")
  .setDescription("Start a game")
  .addStringOption((option) =>
    option.setName("level").setDescription("Difficulty").setChoices(["easy", "hard"]).setRequired(),
  )
  .addIntegerOption((option) =>
    option
      .setName("rounds")
      .setDescription("Length")
      .setChoices([
        { name: "Short", value: 3 },
        { name: "Long", value: 10 },
      ]),
  )
  .execute(async (ctx) => {
    // level: "easy" | "hard", rounds: 3 | 10 | undefined
    const { level, rounds = 3 } = ctx.options
    await ctx.reply(`Level ${level}, ${rounds} rounds`)
  })
```

## Autocomplétion

La fonction reçoit la saisie de l'utilisateur dans `ctx.value`. Elle a 3 secondes pour répondre. Discord montre les 25 premières suggestions.

```ts
import { GlyriaCommand } from "@glyria/bot"

const cities = ["Lyon", "Paris", "Tokyo"]

export default new GlyriaCommand()
  .setName("weather")
  .setDescription("Weather of a city")
  .addStringOption((option) =>
    option
      .setName("city")
      .setDescription("City")
      .setRequired()
      .setAutocomplete((ctx) =>
        cities.filter((city) => city.toLowerCase().startsWith(ctx.value.toLowerCase())),
      ),
  )
  .execute(async (ctx) => {
    await ctx.reply(`Looking at ${ctx.options.city}`)
  })
```

L'utilisateur peut quand même envoyer une valeur non proposée. Vérifiez-la.

## Sous-commandes

Une commande avec des sous-commandes n'a ni options ni `execute()` à elle.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("role")
  .setDescription("Manage roles")
  .setGuildOnly()
  .addSubcommand((subcommand) =>
    subcommand
      .setName("add")
      .setDescription("Give a role")
      .addUserOption((option) => option.setName("user").setDescription("Who").setRequired())
      .addRoleOption((option) => option.setName("role").setDescription("Which").setRequired())
      .execute(async (ctx) => {
        const { user, role } = ctx.options
        await ctx.guild.members.addRole(user.id, role.id)
        await ctx.success(`${user} has the role ${role}.`)
      }),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("list")
      .setDescription("Show roles")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("all")
          .setDescription("Every role")
          .execute(async (ctx) => {
            const roles = await ctx.guild.roles.fetchAll()
            await ctx.info(roles.map((role) => role.name).join("\n"))
          }),
      ),
  )
```

Appelez `setGuildOnly()` avant `addSubcommand()`, pour que les fonctions sachent que `ctx.guild` existe. Cette commande crée `/role add` et `/role list all`.

## Menus contextuels

Ces commandes apparaissent dans le menu du clic droit. `ctx.target` est l'utilisateur ou le message.

```ts
// src/commands/avatar.ts
import { GlyriaUserCommand } from "@glyria/bot"

export default new GlyriaUserCommand()
  .setName("Show avatar")
  .execute(async (ctx) => {
    await ctx.reply(ctx.target.avatarUrl())
  })
```

```ts
// src/commands/countWords.ts
import { GlyriaMessageCommand } from "@glyria/bot"

export default new GlyriaMessageCommand()
  .setName("Count words")
  .execute(async (ctx) => {
    const words = ctx.target.content.split(/\s+/).filter(Boolean)
    await ctx.info(`${words.length} words`, { ephemeral: true })
  })
```

## Gardes

Une garde refuse un usage et explique pourquoi à l'utilisateur. Votre fonction ne s'exécute pas.

| Méthode | Effet |
|---|---|
| `setGuildOnly()` | Seulement sur un serveur. `ctx.guild` et `ctx.member` existent toujours |
| `requirePermissions([...])` | L'utilisateur doit avoir ces permissions dans le salon. Refuse les messages privés |
| `requireBotPermissions([...])` | Le bot doit avoir ces permissions dans le salon |
| `setOwnerOnly()` | Seulement le propriétaire de l'application, ou son équipe |
| `setCooldown(...)` | Impose un délai entre deux usages |

Les gardes fonctionnent sur les commandes, les sous-commandes et les [composants](components.md).

`setDefaultPermissions()` est différent. Discord cache alors la commande aux autres membres, et chaque serveur peut changer ce réglage. `requirePermissions()` est vérifié à chaque usage et personne ne peut le changer.

`setLocations()`, `setInstallationTypes()` et `setNsfw()` choisissent où la commande existe.

## Délais (cooldowns)

Une durée est un nombre de millisecondes, ou un texte comme `"30s"`, `"5m"`, `"2h"` ou `"1d"`.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("daily")
  .setDescription("Claim your daily reward")
  .setCooldown({ user: "1d", guild: "5s" })
  .execute(async (ctx) => {
    await ctx.success("Here is your reward.")
  })
```

`setCooldown("10s")` équivaut à `setCooldown({ user: "10s" })`. Les cibles sont `user`, `guild` et `global`. Les délais sont gardés dans le [store](store.md), un redémarrage ne les efface donc pas.

Le délai d'une commande est partagé par ses sous-commandes, sauf si elles ont le leur.

## Traductions

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("hello")
  .setNameLocalizations({ fr: "bonjour" })
  .setDescription("Say hello")
  .setDescriptionLocalizations({ fr: "Dire bonjour" })
  .execute(async (ctx) => {
    await ctx.reply(ctx.locale === "fr" ? "Bonjour !" : "Hello!")
  })
```
