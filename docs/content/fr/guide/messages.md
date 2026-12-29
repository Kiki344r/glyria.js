---
title: Constructeurs de messages
description: Embeds, composants de mise en page, fichiers et mentions.
---

Les constructeurs sont de simples fonctions. Ils se placent tels quels dans `components`, `embeds` ou `ctx.showModal()`. Quand une limite de Discord n'est pas respectée, le message n'est pas envoyé et l'erreur dit quoi corriger.

## Embeds

```ts
import { embed, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("server")
  .setDescription("Show the server")
  .setGuildOnly()
  .execute(async (ctx) => {
    const guild = await ctx.guild.fetch()
    await ctx.reply({
      embeds: [
        embed({
          title: guild.name,
          color: "#5865F2",
          fields: [{ name: "Members", value: `${guild.memberCount ?? "?"}`, inline: true }],
          timestamp: new Date(),
        }),
      ],
    })
  })
```

## Composants de mise en page

Un message fait de composants de mise en page ne peut avoir ni `content`, ni `embeds`, ni sondage, ni autocollants.

```ts
import {
  actionRow,
  button,
  collapsible,
  container,
  GlyriaCommand,
  mediaGallery,
  section,
  separator,
  textDisplay,
  thumbnail,
} from "@glyria/bot"

export default new GlyriaCommand()
  .setName("news")
  .setDescription("Show the news")
  .execute(async (ctx) => {
    await ctx.reply({
      components: [
        container(
          { accentColor: "#5865F2" },
          textDisplay("# News"),
          section(
            { accessory: thumbnail({ url: "https://example.com/logo.png" }) },
            textDisplay("Version 2 is here."),
          ),
          separator({ spacing: "large" }),
          mediaGallery({ url: "https://example.com/map.png", description: "The new map" }),
          collapsible({ label: "Fixes", components: [textDisplay("Cows no longer stack.")] }),
          actionRow(button({ style: "link", url: "https://example.com", label: "Read more" })),
        ),
      ],
    })
  })
```

| Fonction | Affiche |
|---|---|
| `container` | Un cadre autour d'autres composants |
| `textDisplay` | Du texte Markdown |
| `section` | Du texte avec un bouton, une miniature ou un menu à côté |
| `separator` | Un espace, avec une ligne par défaut |
| `mediaGallery` | Des images et des vidéos |
| `file` | Un fichier envoyé avec le message |
| `collapsible` | Des parties que l'utilisateur ouvre et ferme |
| `actionRow` | Des boutons, ou un menu de sélection |

## Fichiers

Un fichier vient d'un chemin ou de données. Utilisez `attachment://<name>` pour l'afficher dans un embed ou un composant. N'utilisez jamais un chemin écrit par un utilisateur : il pourrait lire n'importe quel fichier.

```ts
import { file, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("report")
  .setDescription("Send a report")
  .execute(async (ctx) => {
    await ctx.reply({
      components: [file({ url: "attachment://report.json" })],
      files: [{ name: "report.json", data: JSON.stringify({ ok: true }) }],
    })
  })
```

## Mentions

Par défaut, un message ne notifie que les utilisateurs qu'il mentionne. `@everyone`, `@here` et les rôles restent silencieux.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("match")
  .setDescription("Announce a match")
  .setGuildOnly()
  .addRoleOption((option) => option.setName("role").setDescription("Players").setRequired())
  .execute(async (ctx) => {
    const { role } = ctx.options
    await ctx.reply({ content: `${role} A match starts!`, allowedMentions: { roles: [role.id] } })
  })
```

`allowedMentions: false` ne notifie personne.
