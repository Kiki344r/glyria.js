/** An optional tool of a new project. */
export interface Tool {
  question: string
  /** Names of its configuration, whatever its format. */
  configuration: RegExp
  /** Its configuration, by path. */
  files: Readonly<Record<string, string>>
  scripts: Readonly<Record<string, string>>
  devDependencies: Readonly<Record<string, string>>
}

// The style of the template, so that the first `npm run format` changes nothing.
const prettierConfig = `{
  "semi": false,
  "printWidth": 100
}
`

const eslintConfig = `import eslint from "@eslint/js"
import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"

export default defineConfig(globalIgnores(["dist/", ".glyria/"]), {
  files: ["**/*.ts"],
  extends: [eslint.configs.recommended, tseslint.configs.recommended],
  languageOptions: { parserOptions: { projectService: true } },
  rules: {
    // Finds a forgotten \`await\`, such as in front of \`ctx.reply()\`.
    "@typescript-eslint/no-floating-promises": "error",
  },
})
`

/** Tools `glyria init` can set up, by the name of their flag. */
export const tools = {
  prettier: {
    question: "Set up Prettier, to format the code?",
    configuration: /^(\.prettierrc|prettier\.config\.)/,
    files: { ".prettierrc": prettierConfig },
    scripts: { format: "prettier --write ." },
    devDependencies: { prettier: "^3.0.0" },
  },
  eslint: {
    question: "Set up ESLint, to find mistakes?",
    configuration: /^(\.eslintrc|eslint\.config\.)/,
    files: { "eslint.config.js": eslintConfig },
    scripts: { lint: "eslint ." },
    devDependencies: {
      "@eslint/js": "^10.0.0",
      eslint: "^10.0.0",
      "typescript-eslint": "^8.79.0",
    },
  },
} satisfies Record<string, Tool>

export type ToolName = keyof typeof tools
