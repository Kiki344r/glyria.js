/** Sets the version of every package: `npx tsx scripts/version.ts <version | prerelease>`. */
import { repository } from "./packages.js"
import { setVersion } from "./versioning.js"

const [target, ...rest] = process.argv.slice(2)
if (!target || rest.length) {
  throw new Error("Usage: npx tsx scripts/version.ts <version | prerelease>")
}
const version = setVersion(repository, target)

console.log(`Every package is now ${version}. Next steps:
  npm install                      # updates package-lock.json
  npm run build && npm run build:native && npm test
  npx tsx scripts/publish.ts v2-dev --dry-run
  git commit -am "${version}" && git tag -a v${version} -m "${version}"
  git push origin v2 --follow-tags`)
