# Glyria.js v2 : définition du projet

Ce document fait référence pour la branche `v2`. Il fixe ce qui est décidé et liste ce qui reste à trancher. La roadmap de la v1 se trouve dans le `todo.md` de `main`.

## Le projet

Glyria.js est un framework TypeScript pour créer des bots Discord. Son argument principal est la **simplicité** : l'architecture sert cette simplicité, elle n'est pas ce qu'on vend.

- **Nom** : Glyria.js, paquet `@glyria/bot`, documentation sur [js.glyria.app](https://js.glyria.app).
- **v2** : réécriture sans le paquet `discord.js`.
- **v1** : la 1.x reste en maintenance.
- **Langages** : les devs n'écrivent que du TypeScript. Go fait tourner le gateway et le REST, du dev local au multi-machine, et reste caché derrière.

Les canaux de publication sont décrits dans [VERSIONING.md](./VERSIONING.md).

## Architecture

Par défaut, un bot tourne en **mono-shard, sans service à installer**.

Le framework repose sur trois briques, chacune derrière une interface Glyria et remplaçable par config :

| Brique | Rôle | Au début | Ensuite |
|---|---|---|---|
| `gateway` | Recevoir les événements Discord | `@discordjs/ws` | Module Go, dans tous les modes |
| `rest` | Appeler l'API Discord | `@discordjs/rest` | Module Go, dans tous les modes |
| `cache` | Garder guilds, salons, membres… | Aucun | Aucun par défaut, module à ajouter |

- Les types Discord viennent de `discord-api-types`.
- `@discordjs/ws` et `@discordjs/rest` sont des détails d'implémentation : aucun de leurs types n'apparaît dans l'API publique. Sinon, passer à Go casserait le code des bots.
- NATS n'intervient que si le bot tourne sur plusieurs machines.

### Un seul gateway et un seul REST, partout

À terme, les modules Go `gateway` et `rest` servent dans tous les modes. `@discordjs/ws` et `@discordjs/rest` ne sont qu'une étape de transition, retirée une fois les modules Go prêts.

| Mode | Gateway et REST Go |
|---|---|
| Dev (`glyria dev`) | Lancés par Glyria à côté du bot, restent en vie quand le bot redémarre |
| Production mono-shard | Lancés par Glyria à côté du bot, sur la même machine |
| Plusieurs machines | Services séparés, reliés par NATS |

- **Pas de doublon** : une seule implémentation à maintenir, au lieu d'une en TypeScript et une en Go. Le dev local utilise le même code que la production.
- **Hot reload sans risque en dev** : le bot redémarre à chaque sauvegarde sans se reconnecter à Discord. Il ne consomme donc pas le quota de connexions (1 000 `IDENTIFY` par 24 h par défaut), et le suivi des rate limits REST survit au redémarrage.
- **Toujours rien à installer** : le dev ne doit avoir ni à installer Go, ni à lancer un service lui-même.

### Pas de cache par défaut

Un bot Glyria démarre **sans cache**. Le dev en ajoute un seulement s'il en a besoin : un module fourni par Glyria, ou le sien en implémentant l'interface `cache`.

- **Pourquoi** : moins de mémoire, un démarrage plus simple, et rien à reconstruire quand le bot redémarre sans que le gateway se reconnecte.
- **Ce qui marche sans cache** : les commandes et les composants. Une interaction contient déjà l'utilisateur, le membre, ses permissions, l'ID de la guild et les objets passés en option.
- **Ce qui demande un cache** : l'état précédent d'un objet modifié ou supprimé, les listes complètes (toutes les guilds, tous les salons) sans appel API, et les lectures très fréquentes.

## Règles dès l'alpha

Ces règles s'appliquent même en mono-shard, là où elles paraissent superflues. Un bot écrit pour l'alpha doit pouvoir passer aux modules Go sans être réécrit.

1. **Les lectures sont toujours asynchrones**, avec ou sans cache. Ni un cache distant ni l'API ne peuvent répondre de façon synchrone.
   ```ts
   const guild = await client.guilds.get(id)
   ```
2. **Chaque événement porte son `shardId`.**
3. **Aucun état caché dans le process.** Cooldowns et sessions passent par un `Store`.
4. **Pas de compteur global trompeur.** `client.guilds.size` n'existe pas : avec plusieurs shards, il ne compterait que les guilds locales.
5. **Un accès brut reste toujours possible**, à l'API comme aux événements. Un dev n'est jamais bloqué par une fonctionnalité que Glyria ne couvre pas encore.
6. **Les tests simulent le cas distribué**, avec un faux gateway distant et un cache ralenti. C'est ce qui garantit que les règles 1 à 4 tiennent.

## Ce qui démarque Glyria.js

- **Options de commande typées automatiquement** : le type de `ctx.options` est déduit de la définition de la commande.
- **Un `ctx` agréable** : `ctx.success()` pour répondre, `ctx.options` pour lire les options, `ctx.api` pour l'accès brut.
- **`glyria deploy`** : enregistre les commandes auprès de Discord, séparément du démarrage du bot.
- **Redémarrages sans coupure**, en dev comme en production : une fois le gateway Go en place, le process du bot redémarre sans couper la connexion à Discord. La v1 sait déjà recharger les handlers à chaud avec `glyria reload`, mais un redémarrage complet y coupe la connexion.

Aperçu, syntaxe non définitive :

```ts
export default new GlyriaCommand()
  .setName("ban")
  .setDescription("Bannir un membre")
  .addUserOption((o) => o.setName("user").setDescription("Membre à bannir").setRequired(true))
  .addStringOption((o) => o.setName("reason").setDescription("Raison"))
  .execute(async (ctx) => {
    const { user, reason } = ctx.options // user : requis, reason : string | undefined
    // ...
    await ctx.success("Membre banni")
  })
```

## Ce que ça change dans le code actuel

La branche `v2` part du code de la v1. Points en conflit avec les décisions ci-dessus :

| Code actuel | À faire |
|---|---|
| `GlyriaClient` hérite du `Client` de discord.js (`src/core/client.ts`) | Client propre, construit sur les trois briques |
| Les globals réexportent discord.js (`src/runtime/globals.ts`) | Retirer discord.js des globals |
| Les commandes sont enregistrées au `login()` (`src/managers/commands.ts`) | Déplacer vers `glyria deploy` |
| `CooldownStore` garde une `Map` locale (`src/core/guards.ts`) | Passer par le `Store` |
| `StoreAdapter` n'a ni expiration ni opération atomique (`src/core/store.ts`) | Étendre l'interface, sinon des cooldowns partagés entre process seraient faux |
| `confirm()` et `paginate()` attendent le clic en mémoire (`src/core/context/ReplyableContext.ts`) | Garder la session dans le `Store` et router les clics comme des composants normaux |

## Étapes

### 1. Alpha

- [ ] Interfaces `gateway`, `rest` et `cache`
- [ ] Implémentations par défaut : `@discordjs/ws`, `@discordjs/rest`, aucun cache
- [ ] Module de cache en mémoire, optionnel
- [ ] Faux gateway distant et cache ralenti pour les tests
- [ ] Client et événements sans `discord.js`, avec `shardId` et accès brut
- [ ] `Store` étendu, cooldowns et sessions migrés dessus
- [ ] Options typées et nouveau `ctx`
- [ ] `glyria deploy`
- [ ] Dépendance `discord.js` retirée

### 2. Gateway et REST en Go

- [ ] Modules Go `gateway` et `rest` derrière les mêmes interfaces
- [ ] Lancement automatique par Glyria, en dev et en mono-shard
- [ ] Redémarrage du bot sans couper la connexion à Discord
- [ ] `@discordjs/ws` et `@discordjs/rest` retirés

### 3. Scaling

- [ ] Plusieurs shards
- [ ] Module de cache partagé entre process
- [ ] NATS pour les bots sur plusieurs machines

## À trancher

- **`ctx.g`** : `ctx.success()` remplace-t-il `ctx.g.reply.success()`, ou les deux coexistent-ils ?
- **Lecture sans cache** : que fait `client.guilds.get(id)` ? Proposition : lire le cache s'il y en a un, sinon appeler l'API. Le code du bot reste le même avec ou sans cache, et un cache vide ralentit le bot sans le casser.
- **Distribution des modules Go** : comment les livrer sans installation ? Piste : des binaires précompilés par plateforme, installés avec le paquet npm, comme le fait esbuild. Que fait-on sur une plateforme sans binaire ?
- **Transport local** : comment le bot parle-t-il aux modules Go sur une seule machine, sans NATS (socket Unix, WebSocket local, stdio) ? La connexion doit pouvoir se rétablir après un redémarrage du bot.
- **Événements pendant un redémarrage** : le gateway les garde-t-il en attente, et combien de temps ? Une interaction expire si le bot n'y répond pas en 3 secondes.
- **Module de cache après un redémarrage** : un cache en mémoire repart vide, car Discord n'envoie les `GUILD_CREATE` qu'à la connexion. Accepte-t-on qu'il se remplisse au fil des lectures, ou le module officiel doit-il vivre hors du process du bot (Go, Redis) ?
- **Périmètre repris de la v1** : que garde-t-on des modules, du studio, de `replay`, de `bench`, du canvas et des auto-imports, et pour quelle étape ?
- **Migration** : fournit-on un guide ou un outil pour passer de la 1.x à la 2.0 ?
- **Maintenance de la 1.x** : correctifs seulement ou nouvelles fonctionnalités aussi, et jusqu'à quand ?
