import { stripVTControlCharacters } from "node:util"
import { vi } from "vitest"

/** Silences the terminal. Returns what was printed, without colors. */
export const captureOutput = (): (() => string) => {
  let text = ""
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, "write").mockImplementation((chunk) => {
      text += String(chunk)
      return true
    })
  }
  return () => stripVTControlCharacters(text)
}
