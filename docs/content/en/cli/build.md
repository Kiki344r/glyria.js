---
title: glyria build
description: Check the types and compile the bot into dist/.
order: 3
---

```bash
npm run build
```

It uses the TypeScript and the `tsconfig.json` of your project.

- `dist/` is replaced only when everything succeeded. A failure keeps the previous build.
- A command or an event that was not compiled stops the build: add it to `include`.
- Path aliases (`paths`) stop the build. The compiler leaves imports as they are, so Node.js would not find the files. Use relative imports that end in `.js`.
