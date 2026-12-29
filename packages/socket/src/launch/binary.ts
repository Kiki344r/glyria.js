import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { SocketError } from "../socketError.js"

/** Finds the executable: `GLYRIA_BINARY`, or the package of the current platform. */
export const findBinary = (): string => {
  const override = process.env["GLYRIA_BINARY"]
  if (override) {
    const path = resolve(override)
    if (existsSync(path)) return path
    throw new SocketError(
      "binary_missing",
      `GLYRIA_BINARY points to ${path}, which does not exist.`,
    )
  }
  const name = `@glyria/native-${process.platform}-${process.arch}`
  const file = process.platform === "win32" ? "glyria.exe" : "glyria"
  let cause: unknown
  try {
    const manifest = createRequire(import.meta.url).resolve(`${name}/package.json`)
    const path = join(dirname(manifest), "bin", file)
    if (existsSync(path)) return path
  } catch (error) {
    cause = error
  }
  throw new SocketError(
    "binary_missing",
    `The Glyria executable for ${process.platform}-${process.arch} is missing. Install the package ${name} with the same version as @glyria/bot, without omitting optional dependencies, or set GLYRIA_BINARY to the path of the executable.`,
    undefined,
    { cause },
  )
}
