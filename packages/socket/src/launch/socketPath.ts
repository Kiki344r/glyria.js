import { createHash, randomBytes } from "node:crypto"
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { homedir, userInfo } from "node:os"
import { join } from "node:path"
import { SocketError } from "../socketError.js"

/**
 * Creates a folder that only the current user can use. Refuses one that another user could have
 * prepared, since the token of the bot goes through the socket inside it.
 */
export const privateFolder = (path: string): string => {
  try {
    mkdirSync(path, { mode: 0o700 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
  }
  const stats = lstatSync(path)
  if (!stats.isDirectory() || stats.uid !== process.getuid?.()) {
    throw new SocketError(
      "start_failed",
      `${path} must be a folder owned by you. Delete it, or ask its owner to, then start the bot again.`,
    )
  }
  if (stats.mode & 0o077) chmodSync(path, 0o700)
  return path
}

/** Folder of the files of the user, which other users cannot read or change. */
const userFolder = (): string => {
  if (process.platform !== "win32") return privateFolder(`/tmp/glyria-${process.getuid!()}`)
  // The profile of a user is private by default.
  const path = join(homedir(), "AppData", "Local", "glyria")
  mkdirSync(path, { recursive: true })
  return path
}

/**
 * The key that the bot and the process share to check each other, and the file that holds it. It is
 * created on first use. Launchers that start at the same time agree on one key: the file appears
 * whole, and only the first one is kept.
 */
export const sharedKey = (folder: string = userFolder()): { file: string; key: Buffer } => {
  const file = join(folder, "key")
  if (!existsSync(file)) {
    const draft = `${file}.${randomBytes(8).toString("hex")}`
    writeFileSync(draft, randomBytes(32), { flag: "wx", mode: 0o600 })
    try {
      linkSync(draft, file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    } finally {
      rmSync(draft)
    }
  }
  const stats = lstatSync(file)
  const exposed =
    process.platform !== "win32" && (stats.uid !== process.getuid!() || stats.mode & 0o077)
  const key = stats.isFile() && !exposed ? readFileSync(file) : undefined
  if (key?.length !== 32) {
    throw new SocketError(
      "start_failed",
      `${file} is not a key of Glyria. Delete it, then start the bot again.`,
    )
  }
  return { file, key }
}

/**
 * Where the process of a project listens: the same path for the same project and user, whatever the
 * environment of the terminal. Unix socket paths are limited to about 104 bytes, hence `/tmp` and
 * a hash instead of the temporary folder of the user and the path of the project.
 */
export const socketPath = (directory: string): string => {
  const project = realpathSync.native(directory)
  if (process.platform === "win32") {
    return `\\\\.\\pipe\\glyria-${hash(`${userInfo().username}\n${project}`)}`
  }
  return join(userFolder(), `${hash(project)}.sock`)
}

const hash = (value: string): string =>
  createHash("sha256").update(value).digest("hex").slice(0, 16)
