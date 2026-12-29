import js from "@eslint/js"
import tseslint from "@typescript-eslint/eslint-plugin"
import parser from "@typescript-eslint/parser"

/** Imports each package may use, besides Node.js and its own files. See PROJECT.md. */
const allowedImports: Record<string, string[]> = {
  core: ["discord-api-types"],
  socket: [],
  gateway: ["@glyria/core", "@glyria/socket", "discord-api-types"],
  rest: ["@glyria/core", "@glyria/socket", "discord-api-types"],
  cache: ["@glyria/core"],
  testing: ["@glyria/core", "discord-api-types"],
  bot: ["@glyria/core", "@glyria/socket", "@glyria/gateway", "@glyria/rest", "discord-api-types", "chokidar", "jiti"],
}

const packageBoundaries = Object.entries(allowedImports).map(([name, allowed]) => {
  const names = allowed.map((entry) => entry.replaceAll("/", "\\/")).join("|")
  return {
    files: [`packages/${name}/src/**/*.ts`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: `^(?!\\.|node:|(?:${names})(?:\\/|$))`,
              message: `Not allowed in @glyria/${name}. Allowed: ${allowed.join(", ") || "only Node.js"}.`,
            },
            { regex: "^(?:\\.\\./)+(?:packages|core|socket|gateway|rest|cache|testing|bot)/src", message: "Import the package by its name." },
          ],
        },
      ],
    },
  }
})

export default [
  { ignores: ["**/dist/**"] },
  {
    files: ["packages/**/*.ts", "scripts/**/*.ts"],
    languageOptions: { parser },
    plugins: { "@typescript-eslint": tseslint },
    rules: {
      ...js.configs.recommended.rules,
      // disable core rules that TypeScript itself already checks
      ...tseslint.configs["eslint-recommended"]?.overrides?.[0]?.rules,
      ...tseslint.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  ...packageBoundaries,
]
