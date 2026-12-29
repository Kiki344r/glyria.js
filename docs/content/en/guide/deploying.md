---
title: Deploying to production
description: Build, start, and keep the connection across restarts.
order: 12
---

## Build and start

```bash
npm ci
npm run build
npm run deploy
npm run start
```

`npm run build` needs TypeScript, a development dependency. After the build, `npm prune --omit=dev` removes it. Do not omit optional dependencies: one of them is the program of your platform.

## What the server needs

- `package.json` with `"type": "module"`, `node_modules/` and `dist/`.
- `TOKEN` in the environment, or in a `.env` file in the project folder.
- The `.glyria/` folder, kept between deployments. It holds the store.

A variable already set in the environment wins over `.env`.

## Process managers

A process manager restarts the bot. For a restart [without disconnecting](restarts.md), it must stop the bot with `SIGTERM`, leave the other process alive, and start again in the same folder. The settings below come from the documentation of each tool.

Start Node.js directly, not through `npm`, so that the signals reach the bot.

### systemd

`SIGTERM` is the default signal. Set `KillMode=process`, so that only the bot is stopped. systemd does not recommend this mode in general, because processes then leave its control. Here this is the goal, and the other process stops by itself after 60 seconds without a bot.

```ini
[Service]
WorkingDirectory=/srv/my-bot
ExecStart=/usr/bin/node node_modules/@glyria/bot/dist/cli/bin.js start
KillMode=process
Restart=on-failure
```

Leave `PrivateTmp` off, its default: the bot finds the open connection through `/tmp`. After `systemctl stop`, the bot stays online for up to 60 seconds.

### pm2

pm2 stops the whole process tree and sends `SIGINT` by default. Both close the connection.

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

`treekill: false` is also the `--no-treekill` flag. The signal is chosen by the `PM2_KILL_SIGNAL` variable of the pm2 daemon, for all its applications:

```bash
pm2 kill
PM2_KILL_SIGNAL=SIGTERM pm2 start ecosystem.config.cjs
```

## Containers

Restarting a container always cuts the connection. Stop the bot with `SIGINT`, so that it leaves Discord properly.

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

Add `node_modules`, `.env` and `.glyria` to `.dockerignore`. Mount a volume on `/app/.glyria`, and give `TOKEN` as an environment variable.

## Missing program

Each platform has its own package: `@glyria/native-<os>-<arch>`, for Linux, macOS and Windows on x64 and arm64. npm installs only the right one. If the bot says that the executable is missing, install that package with the same version as `@glyria/bot`, and do not use `--omit=optional`. `GLYRIA_BINARY` can give the path of the executable.
