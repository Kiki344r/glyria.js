import { rmSync } from "node:fs"
import { GlyriaProcess, type SocketClient } from "@glyria/socket"
import { cacheFolder } from "../../loader/importModule.js"
import { checkProject } from "../../loader/loadProject.js"
import { bold, dim, output, printError } from "../output.js"
import { version } from "../version.js"
import { onSignal } from "../run/onSignal.js"
import { BotProcess } from "./botProcess.js"
import { watchProject } from "./watchProject.js"

/** `glyria dev`: runs the bot in a child process, and replaces it when a file changes. */
export const dev = async (): Promise<void> => {
  const root = process.cwd()
  checkProject(root, "sources")
  output.plain(`${bold("Glyria.js")} ${dim(version)}\n`)

  // Removes the versions of the files saved during the previous sessions.
  rmSync(cacheFolder(root), { recursive: true, force: true })
  const glyria = new GlyriaProcess({ directory: root })
  let bot: BotProcess
  let isRestarting = false
  let isEnding = false
  /**
   * Without it, the connection to Discord would close after 60 seconds without a bot, such as
   * during the time needed to fix a syntax error.
   */
  let session: SocketClient | undefined

  const holdSession = async (): Promise<void> => {
    if (session) return
    try {
      session = await glyria.open({ onClose: () => (session = undefined) })
      if (isEnding) session.close()
    } catch {
      // Only a comfort: the bot reports its own connection problems.
    }
  }
  const startBot = (): BotProcess =>
    new BotProcess(root, {
      onReady: () => void holdSession(),
      onCrash: () => {
        if (!isEnding) output.info("Waiting for a change to start the bot again...")
      },
    })
  const restart = async (files: readonly string[]): Promise<void> => {
    // A change made while the old bot stops is part of the next start.
    if (isRestarting || isEnding) return
    isRestarting = true
    const more = files.length > 1 ? ` and ${files.length - 1} more` : ""
    output.info(`${files[0]}${more} changed, restarting`)
    await bot.stop()
    isRestarting = false
    if (!isEnding) bot = startBot()
  }
  const stopWatching = watchProject(root, (files) => void restart(files))

  const end = async (): Promise<void> => {
    isEnding = true
    let code = 0
    try {
      await stopWatching()
      await bot.stop()
      session?.close()
      await glyria.stop()
      output.info("The bot is offline.")
    } catch (error) {
      printError(error)
      code = 1
    }
    process.exit(code)
  }
  onSignal(
    ["SIGINT", "SIGTERM", "SIGHUP"],
    () => void end(),
    () => bot.kill(),
  )
  bot = startBot()
}
