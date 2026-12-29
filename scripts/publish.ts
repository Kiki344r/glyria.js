/**
 * Publishes the packages: `npx tsx scripts/publish.ts <dist-tag> [--dry-run]`.
 *
 * Build first: `npm run build` and `npx tsx scripts/build-native.ts`.
 */
import { parseArgs } from "node:util"
import { repository } from "./packages.js"
import { publish } from "./publication.js"

const { values, positionals } = parseArgs({
  options: { "dry-run": { type: "boolean", default: false } },
  allowPositionals: true,
})
const [tag, ...rest] = positionals
if (!tag || rest.length) {
  throw new Error("Usage: npx tsx scripts/publish.ts <dist-tag> [--dry-run]")
}
await publish({ root: repository, tag, dryRun: values["dry-run"] })
