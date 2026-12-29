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

| Brique | Rôle | Implémentation |
|---|---|---|
| `gateway` | Recevoir les événements Discord | Module Go, dans tous les modes |
| `rest` | Appeler l'API Discord | Module Go, dans tous les modes |
| `cache` | Garder guilds, salons, membres… | Aucun par défaut, module à ajouter |

- Les types Discord viennent de `discord-api-types`.
- Aucun paquet `@discordjs/*`, même provisoirement : les modules Go sont écrits dès l'alpha.
- Go reste un détail d'implémentation : rien dans l'API publique ne le laisse voir.
- En dev et en mono-shard, le bot parle aux modules Go par un socket local. En multi-shard, le dev choisit son transport (voir « Module Expert »).

### Un seul gateway et un seul REST, partout

Les modules Go `gateway` et `rest` servent dans tous les modes, dès l'alpha.

| Mode | Gateway et REST Go |
|---|---|
| Dev (`glyria dev`) | Lancés par Glyria à côté du bot, restent en vie quand le bot redémarre |
| Production mono-shard | Lancés par Glyria à côté du bot, sur la même machine |
| Multi-shard (module Expert) | Lancés et reliés comme le dev le choisit |

- **Pas de doublon** : une seule implémentation à maintenir, au lieu d'une en TypeScript et une en Go. Le dev local utilise le même code que la production.
- **Hot reload sans risque en dev** : le bot redémarre à chaque sauvegarde sans se reconnecter à Discord. Il ne consomme donc pas le quota de connexions (1 000 `IDENTIFY` par 24 h par défaut), et le suivi des rate limits REST survit au redémarrage.
- **Toujours rien à installer** : le dev ne doit avoir ni à installer Go, ni à lancer un service lui-même.

### Liaison entre le bot et Go

- **Socket local** en dev et en mono-shard : socket Unix, named pipe sous Windows. Le bot s'y reconnecte après un redémarrage, ce que stdio ne permet pas.
- **Binaires précompilés** par plateforme, installés avec le paquet npm, comme le fait esbuild. Le dev n'a pas besoin de Go. Un paquet par plateforme : `@glyria/native-<os>-<arch>`, dont npm n'installe que le bon.
- **Arrêt du bot** : `SIGINT` (Ctrl+C) ferme la session Discord. `SIGTERM` la garde ouverte, pour qu'un nouveau déploiement dans le même dossier reprenne sans coupure.
- **Un seul process Go par bot**, qui porte `gateway` et `rest`. Il survit au bot et s'arrête seul après 60 secondes sans bot, en fermant la session Discord.
- **Pendant un redémarrage du bot**, le gateway garde au plus 1 000 événements et 30 secondes, et jette d'abord les plus anciens. Il jette aussi les interactions reçues depuis plus de 3 secondes : leur token a expiré. Le bot apprend combien d'événements il a perdus. Ces limites sont à ajuster après mesure.
- **Bot connecté mais lent** : rien n'est jeté, sauf les interactions expirées. Les `GUILD_CREATE` du démarrage dépassent facilement 1 000. S'il ne lit plus rien pendant 30 secondes, il est déconnecté.
- **Protocole** : des trames binaires avec du JSON et, à part, les fichiers. Requêtes, réponses, erreurs, annulations et événements passent par la même connexion. Les deux côtés échangent leur version au départ, car le process Go peut survivre à une mise à jour de Glyria.
- **Accès** : seul l'utilisateur système qui a lancé Glyria peut ouvrir le socket. Le bot et le process Go se prouvent en plus leur identité avec une clé privée (`HMAC`), avant l'envoi du token : sous Windows, un autre utilisateur pourrait sinon créer le named pipe à l'avance.
- **Compatibilité** : le format des trames, l'échange de départ et `process.stop` ne changent plus après la première publication. C'est ce qui permet à une version d'arrêter le process d'une autre pour le remplacer.
- **Développer dans ce repo** : les paquets `native-*` ne sont pas liés par npm. `npm run build:native -- --current` compile le binaire, et `GLYRIA_BINARY` donne son chemin.

### Module Expert (multi-shard)

Le multi-shard est un module à part, pour les devs prêts à configurer un peu de Go. Le nom « Expert » est provisoire. Il vient après l'alpha.

- **Le dev choisit son transport** (NATS, Redis, le sien…) en branchant ses propres fonctions d'envoi et de réception, côté Go et côté bot.
- Le mono-shard n'en dépend pas et n'en montre rien : ni option, ni configuration en plus.
- Le code des commandes et des événements reste le même dans les deux cas.

### Paquets

Le dev n'installe que `@glyria/bot`. Le découpage sert à remplacer une brique sans toucher aux autres.

| Paquet | Contenu | Dépend de |
|---|---|---|
| `@glyria/core` | Client, événements, structures, interfaces `gateway`, `rest`, `cache` et `Store` | `discord-api-types` |
| `@glyria/socket` | Liaison locale avec les modules Go. Interne, le dev ne l'importe pas | Rien |
| `@glyria/gateway` | Connexion à Discord : module Go et son client TypeScript | `core`, `socket` |
| `@glyria/rest` | Appels API : module Go et son client TypeScript | `core`, `socket` |
| `@glyria/bot` | Commandes, composants, `ctx`, config, CLI. Réexporte le reste | `core`, `gateway`, `rest`, `socket` |
| `@glyria/cache` | Cache en mémoire, optionnel | `core` |
| `@glyria/testing` | Faux gateway, faux REST, cache ralenti, contexte de test | `core` |

Le code Go est dans `go/`. ESLint vérifie les dépendances entre paquets. Tous les paquets ont la même version. La CLI reste dans `bot`, car `glyria deploy` doit charger les commandes.

### Pas de cache par défaut

Un bot Glyria démarre **sans cache**. Le dev en ajoute un seulement s'il en a besoin : un module fourni par Glyria, ou le sien en implémentant l'interface `cache`.

- **Pourquoi** : moins de mémoire, un démarrage plus simple, et rien à reconstruire quand le bot redémarre sans que le gateway se reconnecte.
- **Ce qui marche sans cache** : les commandes et les composants. Une interaction contient déjà l'utilisateur, le membre, ses permissions, l'ID de la guild et les objets passés en option.
- **Ce qui demande un cache** : l'état précédent d'un objet modifié ou supprimé, les listes complètes (toutes les guilds, tous les salons) sans appel API, et les lectures très fréquentes.

## Ce que Discord impose aux modules Go

Relevé dans la [doc officielle](https://docs.discord.com/developers/reference) le 29 décembre 2026. Elle change souvent : relis les pages [Gateway](https://docs.discord.com/developers/events/gateway), [Gateway Events](https://docs.discord.com/developers/events/gateway-events), [Rate Limits](https://docs.discord.com/developers/topics/rate-limits), [Opcodes and Status Codes](https://docs.discord.com/developers/topics/opcodes-and-status-codes) et le [changelog](https://docs.discord.com/developers/change-log) avant de coder.

### Gateway

**Connexion**
- L'URL vient de `GET /gateway/bot`, avec le nombre de shards conseillé et `session_start_limit`. On garde l'URL pour les reconnexions, mais pas le reste longtemps : il change avec le nombre de guilds.
- Paramètres explicites : `v=10`, `encoding=json`, et au choix `compress=zlib-stream` ou `zstd-stream`. Le contexte de décompression dure toute la connexion et n'est jamais partagé entre deux connexions. La compression de transport exclut `compress: true` dans `IDENTIFY`.
- `IDENTIFY` envoie `token`, `intents` et `properties` (`os`, `browser`, `device`), et accepte `shard`, `presence`, `large_threshold` (50 à 250) et `capabilities`.

**Heartbeat**
- Premier envoi après `heartbeat_interval * jitter` (`jitter` aléatoire entre 0 et 1), puis à chaque intervalle, avec le dernier `s` reçu ou `null`.
- Réponse immédiate si Discord envoie un opcode 1.
- Sans ACK (opcode 11) avant l'envoi suivant, la connexion est morte : la fermer avec un code autre que `1000` ou `1001`, puis reprendre la session.

**Reprise de session**
- Garder `session_id` et `resume_gateway_url` (reçus dans `READY`), plus le dernier `s`. Reprendre sur `resume_gateway_url`, avec les mêmes paramètres d'URL. `RESUMED` marque la fin des événements rejoués.
- `RESUME` après un opcode 7 (possible même avant `HELLO`), un opcode 9 avec `d: true`, une coupure sans code, ou un code qui permet de se reconnecter.
- Nouvel `IDENTIFY`, sur l'URL d'origine, après un opcode 9 avec `d: false`, les codes `4007` et `4009`, ou une reprise qui échoue.
- Fermer avec `1000` ou `1001` détruit la session et met le bot hors ligne : à réserver à un arrêt voulu.
- **Ne jamais se reconnecter** après `4004` (token), `4010` (shard invalide), `4011` (sharding obligatoire), `4012` (version), `4013` (intents invalides) et `4014` (intents non autorisés). L'erreur dit au dev quoi corriger.

**Limites**
- 1 000 `IDENTIFY` par 24 h par défaut, tous shards confondus, `RESUME` non compris. Au-delà, Discord coupe toutes les sessions et **réinitialise le token**. Le module lit `remaining` et `reset_after`, attend plutôt que d'épuiser le quota, et espace ses tentatives après un échec.
- `max_concurrency` `IDENTIFY` par 5 secondes, sinon opcode 9.
- 120 envois par connexion et par 60 secondes, sinon déconnexion (`4008`). Une file d'attente garde de la marge pour les heartbeats.
- 4 096 octets par envoi, sinon `4002`. Le module refuse l'envoi avant qu'il parte.
- Demander tous les membres : 1 fois par guild toutes les 30 secondes, sinon Discord envoie `RATE_LIMITED` avec `retry_after`.

**Événements**
- Envois à couvrir : présence (3), état vocal (4), membres (8), sons du soundboard (31), infos de salon (43). Rejoindre un salon vocal ne demande que l'opcode 4 ; transporter l'audio est un protocole à part, hors de ces modules.
- Un événement inconnu est transmis tel quel, jamais perdu ni bloquant.
- Le contenu `d` passe sans être réinterprété : les ID restent des chaînes, car un entier de 64 bits perd sa précision en JavaScript.
- Discord peut envoyer un événement plusieurs fois, ou jamais. Les traitements doivent le supporter.
- Au démarrage, les guilds arrivent indisponibles, puis par `GUILD_CREATE`. Ce n'est pas l'arrivée du bot sur un serveur.

### REST

**Requêtes**
- Base `https://discord.com/api/v10`. La version est toujours explicite : sans elle, Discord utilise la v6, dépréciée.
- `Authorization: Bot <token>` et `User-Agent: DiscordBot (url, version)`. Sans User-Agent valide, Cloudflare peut bloquer la requête.
- `Content-Type` valide : JSON, formulaire ou `multipart/form-data`. Fichiers en `files[n]`, reste du message dans `payload_json`.
- Tableaux dans l'URL répétés (`id=1&id=2`). `X-Audit-Log-Reason` encodé pour URL, de 1 à 512 caractères.
- Un `204` n'a pas de corps. Les erreurs `50035` détaillent chaque champ fautif : ce détail remonte jusqu'au dev.

**Rate limits**
- Rien en dur : les limites se lisent dans les en-têtes `X-RateLimit-*`. Une file par `X-RateLimit-Bucket` **et** par ressource principale (`channel_id`, `guild_id`, `webhook_id` ou `webhook_id + webhook_token`).
- Limite globale de 50 requêtes par seconde, réglable car Discord peut l'augmenter. Les endpoints d'interaction n'y sont pas soumis : une réponse à une commande ne doit pas attendre derrière elle.
- Sur `429`, attendre `Retry-After` ou `retry_after`, et distinguer `X-RateLimit-Scope` : `user`, `global` ou `shared`. Les routes d'emojis annoncent des quotas parfois faux, donc un `429` y reste possible.
- 10 000 réponses `401`, `403` ou `429` en 10 minutes bannissent temporairement l'**IP** (les `429` `shared` ne comptent pas). Le module les compte et prévient avant le seuil.
- Après un `401`, arrêter les requêtes avec ce token. Après un `404` sur un webhook, ne plus l'appeler.
- Sur `502`, attendre un peu puis réessayer. Une requête qui a pu aboutir n'est pas rejouée à l'aveugle, sinon un message partirait deux fois.

**Interactions**
- Première réponse sous 3 secondes, sinon le token est invalidé. Il reste ensuite valable 15 minutes.

### Conséquences pour `core` et `cache`

- Depuis le 16 novembre 2026, un salon que le bot ne peut pas voir arrive masqué par le gateway (flag `CHANNEL_OBFUSCATED`, `1 << 17`, nom `___hidden___`) et n'apparaît pas dans `GET /guilds/{id}/channels`. Les structures l'indiquent par le flag, jamais par le nom.
- `GUILD_MEMBERS`, `GUILD_PRESENCES` et `MESSAGE_CONTENT` s'activent dans le portail développeur, avec un examen par Discord à partir de 10 000 utilisateurs. Sans `MESSAGE_CONTENT`, les champs de contenu arrivent vides, sauf pour les messages du bot, les DM, les mentions du bot et les commandes de message.

## Règles dès l'alpha

Ces règles s'appliquent même en mono-shard, là où elles paraissent superflues. Un bot écrit pour l'alpha doit pouvoir passer sur plusieurs machines sans être réécrit.

1. **Les lectures sont toujours asynchrones**, avec ou sans cache. Ni un cache distant ni l'API ne peuvent répondre de façon synchrone.
   ```ts
   const cached = await client.guilds.cache.get(id) // cache seulement
   const guild = await client.guilds.fetch(id) // API seulement
   ```
2. **Chaque événement porte son `shardId`.**
3. **Aucun état caché dans le process.** Cooldowns et sessions passent par un `Store`.
4. **Pas de compteur global trompeur.** `client.guilds.size` n'existe pas : avec plusieurs shards, il ne compterait que les guilds locales.
5. **Un accès brut reste toujours possible**, à l'API comme aux événements. Un dev n'est jamais bloqué par une fonctionnalité que Glyria ne couvre pas encore.
6. **Les tests simulent le cas distribué**, avec un faux gateway distant et un cache ralenti. C'est ce qui garantit que les règles 1 à 4 tiennent.

## Choix d'API

- **Tout est directement sur `ctx`.** `ctx.success()`, `ctx.error()`, `ctx.loading()`, `ctx.confirm()`, `ctx.paginate()`, `ctx.edit()`, `ctx.store`… Ni `ctx.g`, ni `createReplyableContext()` : cette surcouche n'existait que pour envelopper les objets de discord.js.
- **Le dev choisit d'où viennent les données.** `guilds.cache.get(id)` lit seulement le cache et renvoie `undefined` si l'objet n'y est pas, donc toujours sans module de cache. `guilds.fetch(id)` appelle seulement l'API. Aucun ne bascule vers l'autre en silence.
- **Pas de fichier d'entrée.** `glyria.config.ts` contient les intents, la présence, le cache, le store et le thème. Glyria crée le client et charge `src/commands/`, `src/events/` et `src/components/`.
- **`ready` part à chaque démarrage du bot**, même quand la session Discord est restée ouverte. L'événement `READY` de Discord s'appelle `shardReady`.
- **Une interaction passe devant les autres événements**, à cause du délai de 3 secondes. C'est la seule exception à l'ordre par shard.
- **`ctx.confirm()` n'attend pas le clic.** La réponse arrive dans `.onConfirm()` de la même commande, avec les mêmes options. C'est ce qui lui permet de fonctionner après un redémarrage du bot.
- **Réponse différée automatique.** Si un handler n'a rien répondu après 2 secondes, Glyria prévient Discord à sa place. `ctx.showModal()` doit donc être appelé avant.
- **Un bouton ouvre un formulaire tout seul** quand il porte le `customId()` d'un composant `modal` qui a `.setTitle()` et `.setFields([...])`. Le type de `ctx.fields` est déduit de cette liste. Pas de composant intermédiaire à écrire.
- **Pas de globals.** Tout s'importe depuis `@glyria/bot`. Des exports bien typés suffisent aux éditeurs pour proposer l'import.

## Ce qui démarque Glyria.js

- **Options de commande typées automatiquement** : le type de `ctx.options` est déduit de la définition de la commande.
- **Un `ctx` agréable** : `ctx.success()` pour répondre, `ctx.options` pour lire les options, `ctx.api` pour l'accès brut.
- **`glyria deploy`** : enregistre les commandes auprès de Discord, séparément du démarrage du bot.
- **Redémarrages sans coupure**, en dev comme en production : le gateway Go vit à côté du bot, dont le process redémarre sans couper la connexion à Discord. La v1 sait déjà recharger les handlers à chaud avec `glyria reload`, mais un redémarrage complet y coupe la connexion.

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

## Reprise du code de la v1

Le dossier `legacy/` est supprimé : ce qui servait à l'alpha est porté dans `packages/`. Le reste, dont le système de modules, se lit dans l'historique git (`git show 9640cbd:src/<fichier>`). Ce qui a changé en route :

| Code v1 | En v2 |
|---|---|
| `GlyriaClient` hérite du `Client` de discord.js | Client propre, construit sur les trois briques |
| `createReplyableContext()` ajoute `ctx.g` | Méthodes directement sur `ctx` |
| Globals auto-importés (`runtime/`, `generate`) | Supprimés |
| Commandes enregistrées au `login()` | `glyria deploy` |
| `CooldownStore` garde une `Map` locale | Passe par le `Store` |
| `StoreAdapter` n'a ni expiration ni opération atomique | Interface étendue, sinon des cooldowns partagés entre process seraient faux |
| `confirm()` et `paginate()` attendent le clic en mémoire | Session dans le `Store`, clics routés comme des composants normaux |

**Hors de l'alpha** : le système de modules, qui revient en premier ensuite. Studio, `replay`, `bench` et canvas deviendraient des paquets optionnels, sans garantie d'être repris dans la v2.

## Étapes

### 1. Alpha

- [x] Monorepo, paquets et règles d'import
- [x] `core` : interfaces `gateway`, `rest`, `cache` et `Store`. `testing` : faux gateway, faux REST, cache ralenti
- [x] Protocole du socket local entre le bot et Go, file d'événements pendant un redémarrage
- [x] Binaires précompilés par plateforme, CI qui compile et teste le Go
- [x] `rest` en Go : requêtes, fichiers, files par bucket, limite globale, suivi des réponses invalides, erreurs détaillées
- [x] `gateway` en Go, mono-shard : connexion, heartbeat, reprise de session, codes de fermeture, quota d'`IDENTIFY`, limite d'envoi, compression
- [x] Tests des deux modules contre un faux Discord : coupures, opcodes 7 et 9, ACK manquant, chaque code de fermeture, `429` de chaque type
- [x] Clients TypeScript de `gateway` et `rest`, lancement automatique par Glyria en dev et en mono-shard
- [x] Redémarrage du bot sans couper la connexion à Discord
- [x] `core` : client, événements avec `shardId`, structures, `cache.get()` et `fetch()`, accès brut
- [x] `bot` : commandes, options typées, `ctx`, composants, cooldowns et sessions dans le `Store`
- [x] `bot` : config, chargement des fichiers, `init`, `dev`, `build`, `start`, `deploy`
- [x] `cache` en mémoire, `legacy/` supprimé
- [x] Doc publique tirée du vrai code, types des exemples vérifiés à chaque build
- [ ] Essai avec un vrai bot Discord, puis publication des paquets

### 2. Scaling, dans le module Expert

- [ ] Transport au choix du dev, branché par ses propres fonctions
- [ ] Plusieurs shards : `shard_id = (guild_id >> 22) % num_shards`, événements sans `guild_id` sur le shard 0, démarrage par groupes de `max_concurrency` dans l'ordre. Obligatoire à partir de 2 500 guilds, maximum par shard
- [ ] Quotas partagés entre les machines : `IDENTIFY` et limite globale REST par bot, réponses invalides par IP
- [ ] Gros bots (plus de 150 000 guilds) : nombre de shards multiple de celui imposé par Discord, paramètre `shard` obligatoire sur `GET /users/@me/guilds`
- [ ] Module de cache partagé entre process
- [ ] Exemple complet de transport avec NATS

## À trancher

- **Plateforme sans binaire Go** : erreur claire au démarrage, ou compilation sur place si Go est installé ?
- **Module Expert** : nom définitif, et forme de la configuration Go.
- **Module de cache après un redémarrage** : un cache en mémoire repart vide, car Discord n'envoie les `GUILD_CREATE` qu'à la connexion. Accepte-t-on qu'il se remplisse au fil des lectures, ou le module officiel doit-il vivre hors du process du bot (Go, Redis) ?
- **Textes vus par les utilisateurs** (erreurs, cooldowns, boutons de `confirm()` et `paginate()`) : ils sont en anglais et fixes. Les rendre traduisibles dans la config, ou suivre la langue de l'utilisateur ?
- **Pied de page du thème** : la v1 ajoutait un texte à chaque message. Le reprend-on ?
- **Migration** : fournit-on un guide ou un outil pour passer de la 1.x à la 2.0 ?
- **Maintenance de la 1.x** : correctifs seulement ou nouvelles fonctionnalités aussi, et jusqu'à quand ?
