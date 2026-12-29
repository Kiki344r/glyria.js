---
title: Répondre
description: Répondre avec ctx, réponses colorées, chargement, confirmation, pages et attente automatique.
---

`ctx` choisit seul le bon appel à Discord. Les commandes et les composants ont les mêmes méthodes.

## Méthodes

| Méthode | Rôle |
|---|---|
| `ctx.reply(message)` | Envoie un message |
| `ctx.success(text)`, `ctx.error(text)`, `ctx.info(text)` | Envoie une carte colorée |
| `ctx.loading(text)` | Envoie un message que le suivant remplace |
| `ctx.edit(changes)` | Modifie le dernier message envoyé par `ctx` |
| `ctx.delete()` | Supprime le dernier message envoyé par `ctx` |
| `ctx.followUp(message)` | Envoie un autre message, sans remplacer un chargement |
| `ctx.defer({ ephemeral })` | Montre que le bot réfléchit |
| `ctx.update(changes)` | Modifie le message d'un composant |
| `ctx.showModal(modal)` | Ouvre un formulaire |
| `ctx.confirm(question)` | Demande avec deux boutons |
| `ctx.paginate(pages)` | Envoie des pages avec des boutons |

Toute méthode qui envoie ou modifie un message le renvoie.

## Réponses simples et colorées

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("status")
  .setDescription("Show the status")
  .execute(async (ctx) => {
    await ctx.reply({ content: "Only you see this", ephemeral: true })
    await ctx.success("Saved")
    await ctx.error("Not found", { ephemeral: true })
    await ctx.info("Nothing new")
  })
```

Les couleurs viennent de `theme` dans [la configuration](../configuration/glyria-config.md). Les réponses colorées acceptent `ephemeral`, `components`, `files`, `allowedMentions` et `silent`.

## Chargement

Le `reply()`, `success()`, `error()`, `info()` ou `loading()` suivant remplace le message de chargement.

```ts
import { GlyriaCommand } from "@glyria/bot"
import { setTimeout as sleep } from "node:timers/promises"

export default new GlyriaCommand()
  .setName("backup")
  .setDescription("Back up the data")
  .execute(async (ctx) => {
    await ctx.loading("Backing up…")
    await sleep(5_000)
    await ctx.success("Done")
  })
```

## Attente automatique

Discord laisse 3 secondes pour répondre. Quand votre fonction n'a rien envoyé après 2 secondes, Glyria demande à Discord de patienter. Votre `reply()` suivant fonctionne toujours.

- Pour une commande, Discord affiche « réfléchit ». Tout le monde le voit.
- Pour un composant, rien ne s'affiche.

Appelez `ctx.defer({ ephemeral: true })` avant un travail long quand la réponse est privée.

`ctx.showModal()` doit être la première réponse. Après 2 secondes de travail, ou après `reply()` ou `defer()`, il échoue. Ouvrez le formulaire d'abord, et faites le travail long à sa validation.

Une commande qui se termine sans aucune réponse affiche une erreur à l'utilisateur. Glyria affiche un avertissement.

## Confirmation

`ctx.confirm()` envoie la question et rend la main. La réponse va à `onConfirm()` de la même commande ou du même composant. Cela fonctionne même si le bot redémarre entre-temps.

```ts
import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("reset")
  .setDescription("Delete a score")
  .addUserOption((option) => option.setName("user").setDescription("Whose").setRequired())
  .execute(async (ctx) => {
    await ctx.confirm(`Delete the score of ${ctx.options.user}?`, { danger: true })
  })
  .onConfirm(async (ctx) => {
    const { user } = ctx.options
    await ctx.store.delete(`score:${user.id}`)
    await ctx.success("Score deleted")
  })
```

- `onConfirm` reçoit ce que l'utilisateur avait donné : `options`, `target`, `params`, `values` ou `fields`.
- Seul l'utilisateur interrogé peut répondre, une fois.
- La réponse suivante, comme `ctx.success()`, remplace la question.
- Les gardes sont revérifiées. Les délais ne repartent pas.
- On ne peut pas appeler `ctx.confirm()` dans `onConfirm()`.

Options : `confirmLabel`, `cancelLabel`, `cancelledText`, `danger`, `ephemeral` et `timeout` (15 minutes par défaut).

## Pages

```ts
import { embed, GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("help")
  .setDescription("Show the help")
  .execute(async (ctx) => {
    await ctx.paginate(
      ["First page", { embeds: [embed({ title: "Second page" })] }, { content: "Third page" }],
      { ephemeral: true, timeout: "10m" },
    )
  })
```

Une page est un texte ou un message. Elle ne peut pas avoir de fichiers : utilisez des liens. Les boutons fonctionnent 1 heure par défaut, même après un redémarrage. Seul l'auteur de la commande peut les utiliser.
