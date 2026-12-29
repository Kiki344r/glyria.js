import { join } from "node:path"
import { FileStore } from "@glyria/core"
import { SocketGateway } from "@glyria/gateway"
import { SocketRest } from "@glyria/rest"
import { GlyriaProcess } from "@glyria/socket"
import type { ProjectFiles } from "../../loader/layout.js"
import { loadProject } from "../../loader/loadProject.js"
import { GlyriaBot, type GlyriaBotOptions } from "../../runtime/glyriaBot.js"
import { CliError } from "../cliError.js"
import { findToken, loadEnvironment } from "../environment.js"
import { output, printError } from "../output.js"

/** Time given to the running handlers and to the last requests, before the process exits anyway. */
const stopTimeout = 15_000

/** Glyria keeps trying while Discord cannot be reached, so silence would look like a bug. */
const slowStart = 5_000

/** How to leave. */
export interface ExitOptions {
  /** Keeps the connection to Discord open, for the next start of the bot. */
  keepSession: boolean
  code: number
}

/** A bot that runs in this process, until it exits. */
export interface RunningBot {
  /** Stops the bot, then exits. Only the first call counts. */
  exit(options: ExitOptions): void
}

/**
 * Loads the project and starts its bot. A failure is shown and ends the process with code 1. It
 * keeps the connection to Discord, since the bot is probably about to be restarted.
 * @param onReady - Called once the bot is connected
 */
export const runBot = (root: string, files: ProjectFiles, onReady?: () => void): RunningBot => {
  const glyria = new GlyriaProcess({ directory: root })
  let bot: GlyriaBot | undefined
  let rest: SocketRest | undefined
  let isLeaving = false

  const leave = async ({ keepSession, code }: ExitOptions): Promise<void> => {
    setTimeout(() => {
      output.error("The bot took too long to stop, so it was interrupted.")
      process.exit(1)
    }, stopTimeout)
    let exitCode = code
    try {
      await bot?.stop({ keepSession })
      rest?.close()
      if (!keepSession) await glyria.stop()
    } catch (error) {
      printError(error)
      exitCode = 1
    }
    process.exit(exitCode)
  }
  const exit = (options: ExitOptions): void => {
    if (isLeaving) return
    isLeaving = true
    void leave(options)
  }
  const fail = (error: unknown): void => {
    // Stopping while the bot starts makes the start fail.
    if (isLeaving) return
    printError(error)
    exit({ keepSession: true, code: 1 })
  }

  const start = async (): Promise<void> => {
    const started = performance.now()
    loadEnvironment(root)
    const { config, handlers } = await loadProject(root, files)
    if (isLeaving) return
    const token = findToken()
    const { open } = glyria
    rest = new SocketRest({ open, token, onWarning: output.warn })
    const gateway = new SocketGateway({
      open,
      onDropped: (count) =>
        output.warn(
          `${count} event${count === 1 ? " was" : "s were"} lost while the bot was away.`,
        ),
    })
    const store = config.store ?? new FileStore(join(root, ".glyria", "store.jsonl"))
    bot = createBot({ config: { ...config, store }, handlers, gateway, rest, token })
    bot.client.on("error", ({ error, source }) => {
      if (source === "gateway") fail(error)
    })
    const slow = setTimeout(
      () => output.info("Still connecting to Discord. Check the network if this lasts."),
      slowStart,
    )
    await bot.start().finally(() => clearTimeout(slow))
    const duration = Math.round(performance.now() - started)
    output.success(`${bot.client.user.username} is online (${duration} ms)`)
    onReady?.()
  }

  process.on("uncaughtException", (error) => {
    if (isLeaving) printError(error)
    else fail(error)
  })
  start().catch(fail)
  return { exit }
}

/** What the constructor refuses is a mistake in the project, such as an unknown intent. */
const createBot = (options: GlyriaBotOptions): GlyriaBot => {
  try {
    return new GlyriaBot(options)
  } catch (error) {
    throw new CliError((error as Error).message, { cause: error })
  }
}
