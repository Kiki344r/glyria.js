import { once } from "node:events"
import { createInterface } from "node:readline/promises"

/** Whether someone can answer: a script or a CI cannot. */
export const canAsk = (): boolean => process.stdin.isTTY && process.stdout.isTTY

/**
 * Asks a yes or no question in the terminal. No is the default.
 * @returns `undefined` when the question was cancelled, with Ctrl+C or Ctrl+D
 */
export const ask = async (question: string): Promise<boolean | undefined> => {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    // Ctrl+C makes the question fail. Ctrl+D closes the terminal, and the question never ends.
    const closed = once(terminal, "close").then(() => undefined)
    const answered = terminal.question(`${question} (y/N) `).catch(() => undefined)
    const answer = await Promise.race([answered, closed])
    return answer === undefined ? undefined : /^y(es)?$/i.test(answer.trim())
  } finally {
    terminal.close()
  }
}
