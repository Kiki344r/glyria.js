import { type ChildProcess, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { stripVTControlCharacters } from "node:util"
import { vi } from "vitest"

export const repository = fileURLToPath(new URL("../../../../../", import.meta.url))
const cli = join(repository, "packages/bot/src/cli/bin.ts")
/** Runs the sources of the packages, without a build. */
const nodeOptions = ["--import", "tsx", "--conditions", "@glyria/source"]

/** A command of the CLI that runs in its own process. */
export class RunningCommand {
  /** What it printed, without colors. */
  output = ""
  readonly #exited: Promise<number | null>

  constructor(readonly process: ChildProcess) {
    for (const stream of [process.stdout!, process.stderr!]) {
      stream.on("data", (chunk: Buffer) => {
        this.output += stripVTControlCharacters(chunk.toString())
      })
    }
    this.#exited = once(process, "exit").then(([code]) => code as number | null)
  }

  /** Waits for texts, in any order, then forgets everything up to the last one. */
  async prints(...texts: string[]): Promise<void> {
    const isComplete = (): boolean => texts.every((text) => this.output.includes(text))
    await vi.waitUntil(isComplete, { timeout: 15_000, interval: 10 }).catch(() => {
      throw new Error(`Not everything was printed: ${texts.join(", ")}. Output:\n${this.output}`)
    })
    const ends = texts.map((text) => this.output.indexOf(text) + text.length)
    this.output = this.output.slice(Math.max(...ends))
  }

  /** Waits for the end, after a signal if there is one. */
  async exits(signal?: NodeJS.Signals): Promise<number | null> {
    if (signal) this.process.kill(signal)
    return this.#exited
  }
}

/** A bot project in a temporary folder. */
export class TestProject {
  readonly root = mkdtempSync(join(tmpdir(), "glyria-bot-"))
  readonly #commands: RunningCommand[] = []

  constructor(readonly environment: NodeJS.ProcessEnv = {}) {
    const type = process.platform === "win32" ? "junction" : "dir"
    symlinkSync(join(repository, "node_modules"), join(this.root, "node_modules"), type)
  }

  /** Starts `glyria` in the project. */
  run(...args: string[]): RunningCommand {
    const child = spawn(process.execPath, [...nodeOptions, cli, ...args], {
      cwd: this.root,
      env: { ...process.env, NO_COLOR: "1", ...this.environment },
      stdio: ["ignore", "pipe", "pipe"],
    })
    const command = new RunningCommand(child)
    this.#commands.push(command)
    return command
  }

  /** Runs `glyria` until it ends, and returns what it printed. */
  async finish(...args: string[]): Promise<{ code: number | null; output: string }> {
    const command = this.run(...args)
    const code = await command.exits()
    return { code, output: command.output }
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), "utf8")
  }

  write(path: string, content: string): void {
    const target = join(this.root, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }

  /** Makes the compiler read the sources of the packages, like `nodeOptions`. */
  useSources(): void {
    const config = JSON.parse(this.read("tsconfig.json")) as { compilerOptions: object }
    Object.assign(config.compilerOptions, { customConditions: ["@glyria/source"] })
    this.write("tsconfig.json", JSON.stringify(config))
  }

  /** Runs the compiler without writing anything. */
  typeCheck(): string {
    const compiler = join(repository, "node_modules/typescript/bin/tsc")
    const result = spawnSync(process.execPath, [compiler, "--noEmit"], { cwd: this.root })
    return `${result.stdout}${result.stderr}`
  }

  remove(): void {
    for (const { process } of this.#commands) process.kill("SIGKILL")
    rmSync(this.root, { recursive: true, force: true, maxRetries: 10 })
  }
}
