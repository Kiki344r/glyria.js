---
title: glyria dev
description: Démarrer le bot et le relancer à chaque sauvegarde.
---

```bash
npm run dev
```

- Le bot redémarre quand un fichier de `src/`, `glyria.config.ts` ou `.env` change.
- La connexion à Discord reste ouverte pendant le redémarrage.
- Après un plantage ou une erreur dans un fichier, il attend votre prochain changement.
- Il ne vérifie pas les types. Votre éditeur et [`glyria build`](build.md) le font.
- Ctrl+C arrête le bot et le met hors ligne. Un second Ctrl+C force la sortie.

Ne le lancez pas dans un dossier où tourne `glyria start`. Voir les [redémarrages](../guide/restarts.md).
