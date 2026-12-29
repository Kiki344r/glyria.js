import { checkProject } from "../../loader/loadProject.js"
import { onSignal } from "../run/onSignal.js"
import { runBot } from "../run/runBot.js"

/** `glyria start`: runs the build in this process, until a signal or an error ends it. */
export const start = async (): Promise<void> => {
  const root = process.cwd()
  checkProject(root, "build")
  const bot = runBot(root, "build")
  onSignal(["SIGINT"], () => bot.exit({ keepSession: false, code: 0 }))
  onSignal(["SIGTERM"], () => bot.exit({ keepSession: true, code: 0 }))
}
