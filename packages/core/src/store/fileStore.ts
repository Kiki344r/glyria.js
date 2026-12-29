import {
  appendFileSync,
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { dirname, resolve } from "node:path"
import type { StoredValue } from "./expiringMap.js"
import { ExpiringMap } from "./expiringMap.js"
import { LocalStore } from "./localStore.js"

const header = '{"glyria":"store","version":1}'

/** Lines the file can always have, so that a small store is not rewritten all the time. */
const minimumLines = 1_000

/** `[key]` removes a value, `[key, value]` keeps it forever, `[key, value, expiresAt]` for a time. */
const toLine = (key: string, value: StoredValue | undefined): string => {
  if (!value) return `[${JSON.stringify(key)}]\n`
  const expiration = value.expiresAt === undefined ? "" : `,${value.expiresAt}`
  return `[${JSON.stringify(key)},${value.json}${expiration}]\n`
}

const parseLine = (line: string): unknown[] | undefined => {
  try {
    const parsed: unknown = JSON.parse(line)
    return Array.isArray(parsed) && typeof parsed[0] === "string" ? parsed : undefined
  } catch {
    return undefined
  }
}

const readIfExists = (file: string): string => {
  try {
    return readFileSync(file, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""
    throw error
  }
}

/**
 * Keeps the state of the bot in a file, without a database. Each change is written before its
 * promise resolves, so stopping or killing the bot loses nothing.
 *
 * Only one process can use the file at a time. The values are also kept in memory: use a database
 * for a large bot.
 * @example
 * // glyria.config.ts
 * import { defineGlyriaConfig, FileStore } from "@glyria/bot"
 *
 * export default defineGlyriaConfig({ store: new FileStore("data/store.jsonl") })
 */
export class FileStore extends LocalStore {
  /** Absolute path of the file. */
  readonly path: string
  #values: ExpiringMap | undefined
  #lines = 0
  /** Whether the end of the file is damaged: a line added after it would be lost. */
  #damaged = false

  /** @param path - File to use, created when it does not exist. Do not commit it */
  constructor(path: string = ".glyria/store.jsonl") {
    super()
    this.path = resolve(path)
  }

  protected get values(): ExpiringMap {
    return (this.#values ??= this.#load())
  }

  protected save(key: string, value: StoredValue | undefined): void {
    // The file only grows until most of its lines are outdated.
    const limit = Math.max(minimumLines, this.values.size * 2)
    if (this.#damaged || this.#lines === 0 || this.#lines > limit) this.#rewrite()
    try {
      appendFileSync(this.path, toLine(key, value))
      this.#lines++
    } catch (error) {
      // A full disk can keep the start of the line.
      this.#damaged = true
      throw error
    }
  }

  #load(): ExpiringMap {
    const values = new ExpiringMap()
    const content = readIfExists(this.path)
    if (content === "") return values
    const [first, ...lines] = content.split("\n")
    if (first !== header) {
      throw new Error(
        `${this.path} is not a store of this version of Glyria. Give another path to FileStore, or delete the file.`,
      )
    }
    // A complete file ends with a line break, so its last line is empty.
    this.#damaged = lines.pop() !== ""
    let ignored = this.#damaged ? 1 : 0
    for (const line of lines) {
      const [key, value, expiresAt] = (parseLine(line) ?? []) as [string?, unknown?, number?]
      if (key === undefined) ignored++
      else if (value === undefined) values.delete(key)
      else values.set(key, { json: JSON.stringify(value), expiresAt })
    }
    this.#lines = lines.length + 1
    if (ignored > 0) {
      process.emitWarning(
        `${ignored} damaged line(s) ignored in ${this.path}. The bot was probably stopped while it was writing.`,
        { type: "GlyriaWarning" },
      )
    }
    return values
  }

  /** Writes a new file next to the old one, which stays complete until it is replaced. */
  #rewrite(): void {
    const entries = this.values.entries()
    const temporary = `${this.path}.tmp`
    mkdirSync(dirname(this.path), { recursive: true })
    // Sessions can contain private data: other users of the machine cannot read them.
    const file = openSync(temporary, "w", 0o600)
    try {
      writeFileSync(file, `${header}\n${entries.map((entry) => toLine(...entry)).join("")}`)
      fsyncSync(file)
    } finally {
      closeSync(file)
    }
    renameSync(temporary, this.path)
    this.#lines = entries.length + 1
    this.#damaged = false
  }
}
