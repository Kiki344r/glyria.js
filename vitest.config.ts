import { defineConfig } from "vitest/config"

// Tests run on the sources: no build needed after changing a package.
const conditions = ["@glyria/source"]

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: { include: ["packages/*/test/**/*.test.ts"] },
})
