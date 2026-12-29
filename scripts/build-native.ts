/**
 * Compiles the executable into the `@glyria/native-*` packages.
 *
 * `npx tsx scripts/build-native.ts` builds every platform, `--current` only this one.
 */
import { execFile } from "node:child_process"
import { availableParallelism } from "node:os"
import { join } from "node:path"
import { parseArgs, promisify } from "node:util"
import { binaryPath, readManifest, repository, type Target, targets } from "./packages.js"

const run = promisify(execFile)

const { values } = parseArgs({ options: { current: { type: "boolean", default: false } } })
const wanted = targets.filter(
  ({ platform, arch }) =>
    !values.current || (platform === process.platform && arch === process.arch),
)
if (!wanted.length) throw new Error(`No package for ${process.platform}-${process.arch}.`)

const build = async (target: Target): Promise<void> => {
  const { version } = readManifest(join(repository, "packages", target.name))
  const flags = ["-trimpath", "-ldflags", `-s -w -X main.version=${version}`]
  await run("go", ["build", ...flags, "-o", binaryPath(repository, target), "./cmd/glyria"], {
    cwd: join(repository, "go"),
    env: { ...process.env, CGO_ENABLED: "0", GOOS: target.goos, GOARCH: target.goarch },
  })
  console.log(`Built ${target.name} ${version}`)
}

// Each compilation already uses several cores.
const parallel = Math.max(1, Math.floor(availableParallelism() / 4))
const queue = [...wanted]
await Promise.all(
  Array.from({ length: parallel }, async () => {
    for (let target = queue.shift(); target; target = queue.shift()) await build(target)
  }),
)
