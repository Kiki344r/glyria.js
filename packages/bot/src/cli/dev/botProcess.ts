import { type ChildProcess, fork } from "node:child_process"
import { extname } from "node:path"
import { fileURLToPath } from "node:url"
import { output } from "../output.js"

/** Sent by the child once its bot is connected. */
export const childReady = "ready"
export type ChildMessage = typeof childReady

/** Longer than what the child gives itself. After that, its code blocks it. */
const killTimeout = 16_000

export interface BotProcessEvents {
  onReady(): void
  /** The bot stopped on its own: an error, or `process.exit()`. */
  onCrash(): void
}

/** The bot of `glyria dev`, in its own process. */
export class BotProcess {
  readonly #child: ChildProcess
  readonly #exited: Promise<void>
  #stopping = false

  constructor(root: string, { onReady, onCrash }: BotProcessEvents) {
    // The extension is .ts in the tests of Glyria, which run the sources.
    const script = new URL(`./child${extname(import.meta.url)}`, import.meta.url)
    this.#child = fork(fileURLToPath(script), { cwd: root, stdio: "inherit" })
    this.#child.on("message", (message) => {
      if (message === childReady) onReady()
    })
    this.#exited = new Promise((resolve) => {
      const end = (): void => {
        if (!this.#stopping) onCrash()
        resolve()
      }
      this.#child.once("exit", end)
      this.#child.once("error", (error) => {
        output.error(`The bot could not start: ${error.message}`)
        end()
      })
    })
  }

  /** Stops the bot and waits until it is gone: two bots at once would damage its store. */
  async stop(): Promise<void> {
    this.#stopping = true
    if (this.#child.connected) this.#child.send("stop", () => undefined)
    const timer = setTimeout(() => {
      output.warn("The bot did not stop: a loop probably blocks it. It was killed.")
      this.kill()
    }, killTimeout)
    await this.#exited
    clearTimeout(timer)
  }

  kill(): void {
    this.#child.kill("SIGKILL")
  }
}
