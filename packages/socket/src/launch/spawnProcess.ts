import { spawn } from "node:child_process"
import { tmpdir } from "node:os"
import { dirname } from "node:path"
import { SocketError } from "../socketError.js"

const startTimeout = 10_000
const maxErrorOutput = 4_000

/**
 * Starts the executable, detached from the bot so that it outlives it, and resolves once it
 * listens.
 */
export const spawnProcess = (binary: string, path: string, keyFile: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(binary, ["--socket", path, "--key", keyFile], {
      // Not the folder of the project, which Windows could then not delete.
      cwd: process.platform === "win32" ? tmpdir() : dirname(path),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    })
    let output = ""
    let errors = ""
    const fail = (reason: string, cause?: unknown): void => {
      clearTimeout(timer)
      const detail = errors.trim() ? `\n${errors.trim()}` : ""
      reject(
        new SocketError(
          "start_failed",
          `Glyria could not start ${binary}: ${reason}${detail}`,
          undefined,
          {
            cause,
          },
        ),
      )
    }
    const timer = setTimeout(() => {
      child.kill()
      fail(`it was not ready after ${startTimeout / 1000} seconds.`)
    }, startTimeout)

    child.on("error", (error) => fail(error.message, error))
    child.on("close", (code, signal) => fail(`it stopped with ${signal ?? `code ${code}`}.`))
    child.stderr.on("data", (chunk: Buffer) => {
      errors = (errors + chunk.toString()).slice(-maxErrorOutput)
    })
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString()
      if (!output.includes("ready")) return
      clearTimeout(timer)
      // Nothing keeps the bot alive for this process from now on.
      child.stdout.destroy()
      child.stderr.destroy()
      child.unref()
      resolve()
    })
  })
