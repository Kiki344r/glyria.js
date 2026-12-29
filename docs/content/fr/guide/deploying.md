---
title: Déployer en production
description: Compiler, démarrer et garder la connexion entre les redémarrages.
---

## Compiler et démarrer

```bash
npm ci
npm run build
npm run deploy
npm run start
```

`npm run build` a besoin de TypeScript, une dépendance de développement. Après la compilation, `npm prune --omit=dev` la retire. Ne retirez pas les dépendances optionnelles : l'une d'elles est le programme de votre plateforme.

## Ce que le serveur doit avoir

- `package.json` avec `"type": "module"`, `node_modules/` et `dist/`.
- `TOKEN` dans l'environnement, ou dans un fichier `.env` du dossier du projet.
- Le dossier `.glyria/`, conservé entre les déploiements. Il contient le store.

Une variable déjà définie dans l'environnement l'emporte sur `.env`.

## Gestionnaires de processus

Un gestionnaire de processus redémarre le bot. Pour redémarrer [sans se déconnecter](restarts.md), il doit arrêter le bot avec `SIGTERM`, laisser l'autre processus en vie, et repartir dans le même dossier. Les réglages ci-dessous viennent de la documentation de chaque outil.

Lancez Node.js directement, pas via `npm`, pour que les signaux atteignent le bot.

### systemd

`SIGTERM` est le signal par défaut. Réglez `KillMode=process`, pour que seul le bot soit arrêté. systemd déconseille ce mode en général, car des processus échappent alors à son contrôle. Ici c'est le but, et l'autre processus s'arrête seul après 60 secondes sans bot.

```ini
[Service]
WorkingDirectory=/srv/my-bot
ExecStart=/usr/bin/node node_modules/@glyria/bot/dist/cli/bin.js start
KillMode=process
Restart=on-failure
```

Laissez `PrivateTmp` désactivé, sa valeur par défaut : le bot retrouve la connexion ouverte par `/tmp`. Après `systemctl stop`, le bot reste en ligne jusqu'à 60 secondes.

### pm2

pm2 arrête tout l'arbre des processus et envoie `SIGINT` par défaut. Les deux ferment la connexion.

```js
// ecosystem.config.cjs
module.exports = {
  apps: [
    {
      name: "my-bot",
      script: "node_modules/@glyria/bot/dist/cli/bin.js",
      args: "start",
      treekill: false,
      kill_timeout: 16000,
    },
  ],
}
```

`treekill: false` correspond aussi à l'option `--no-treekill`. Le signal est choisi par la variable `PM2_KILL_SIGNAL` du démon pm2, pour toutes ses applications :

```bash
pm2 kill
PM2_KILL_SIGNAL=SIGTERM pm2 start ecosystem.config.cjs
```

## Conteneurs

Redémarrer un conteneur coupe toujours la connexion. Arrêtez le bot avec `SIGINT`, pour qu'il quitte Discord proprement.

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
STOPSIGNAL SIGINT
CMD ["node", "node_modules/@glyria/bot/dist/cli/bin.js", "start"]
```

Ajoutez `node_modules`, `.env` et `.glyria` à `.dockerignore`. Montez un volume sur `/app/.glyria`, et donnez `TOKEN` en variable d'environnement.

## Programme manquant

Chaque plateforme a son paquet : `@glyria/native-<os>-<arch>`, pour Linux, macOS et Windows en x64 et arm64. npm n'installe que le bon. Si le bot dit que l'exécutable manque, installez ce paquet avec la même version que `@glyria/bot`, et n'utilisez pas `--omit=optional`. `GLYRIA_BINARY` peut donner le chemin de l'exécutable.
