import { styleText } from "node:util"
import { CliError } from "./cliError.js"

type Style = Parameters<typeof styleText>[0]

const print = (stream: NodeJS.WriteStream, mark: string, style: Style, message: string): void => {
  // Continues below the text and not below the mark.
  const text = message.replaceAll("\n", "\n  ").replace(/^ +$/gm, "")
  stream.write(`${styleText(style, mark, { stream })} ${text}\n`)
}

/** Messages of the CLI. */
export const output = {
  plain: (message = ""): void => void process.stdout.write(`${message}\n`),
  info: (message: string): void => print(process.stdout, "-", "cyan", message),
  success: (message: string): void => print(process.stdout, "✓", "green", message),
  warn: (message: string): void => print(process.stderr, "!", "yellow", message),
  error: (message: string): void => print(process.stderr, "✗", "red", message),
}

/** A closed terminal, or `| head`, must not stop the bot before it can leave properly. */
export const ignoreClosedOutput = (): void => {
  for (const stream of [process.stdout, process.stderr]) stream.on("error", () => undefined)
}

export const bold = (text: string): string => styleText("bold", text)
export const dim = (text: string): string => styleText("dim", text)

/** Errors of Glyria whose message already says what to do. Names, because of possible copies. */
const explained = new Set(["GatewayFatalError", "RestError", "SocketError"])

/** Glyria hides the errors of its local connection behind a message for the developer. */
const isExplained = (error: Error): boolean =>
  error instanceof CliError ||
  explained.has(error.name) ||
  (error.cause instanceof Error && error.cause.name === "SocketError")

/** Shows an error: only the message when it says it all, the stack when it comes from code. */
export const printError = (error: unknown): void => {
  if (!(error instanceof Error)) return output.error(`Something threw ${String(error)}`)
  output.error(isExplained(error) ? error.message : (error.stack ?? error.message))
}
