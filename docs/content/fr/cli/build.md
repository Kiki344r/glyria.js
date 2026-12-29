---
title: glyria build
description: Vérifier les types et compiler le bot dans dist/.
---

```bash
npm run build
```

Il utilise le TypeScript et le `tsconfig.json` de votre projet.

- `dist/` n'est remplacé que quand tout a réussi. Un échec garde la compilation précédente.
- Une commande ou un événement non compilé arrête la compilation : ajoutez-le à `include`.
- Les alias de chemins (`paths`) arrêtent la compilation. Le compilateur laisse les imports tels quels, Node.js ne trouverait donc pas les fichiers. Utilisez des imports relatifs qui finissent par `.js`.
