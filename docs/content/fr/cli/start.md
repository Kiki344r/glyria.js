---
title: glyria start
description: Démarrer le bot compilé, en production.
---

```bash
npm run build
npm run start
```

Il exécute les fichiers de `dist/`, et lit `.env` dans le dossier du projet.

## Arrêter

- `SIGINT` (Ctrl+C) met le bot hors ligne.
- `SIGTERM` garde la connexion à Discord 60 secondes, le démarrage suivant la reprend.
- Une erreur non attrapée sort avec le code 1 et garde aussi la connexion.

Les fonctions en cours ont 10 secondes pour finir. Un second signal force la sortie.

Voir les [redémarrages](../guide/restarts.md) et le [déploiement](../guide/deploying.md).
