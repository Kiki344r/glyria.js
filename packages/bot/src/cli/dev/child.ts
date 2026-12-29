// The process of the bot during `glyria dev`. It never ends the connection to Discord: its parent
// does, once no bot will come back.
import { ignoreClosedOutput } from "../output.js"
import { runBot } from "../run/runBot.js"
import { type ChildMessage, childReady } from "./botProcess.js"

ignoreClosedOutput()
const bot = runBot(process.cwd(), "sources", () =>
  process.send?.(childReady satisfies ChildMessage),
)
const leave = (): void => bot.exit({ keepSession: true, code: 0 })

// Any message means "stop". Signals do not exist on Windows.
process.on("message", leave)
// The parent died, even if it could not say it.
process.on("disconnect", leave)
process.on("SIGTERM", leave)
// Ctrl+C and a closed terminal also reach this process, but the parent decides.
process.on("SIGINT", () => undefined)
process.on("SIGHUP", () => undefined)
