import { createRequire } from "node:module"
import { setTimeout as delay } from "node:timers/promises"
import { type OpenSocket, SocketClient, type SocketClientOptions } from "../socketClient.js"
import { SocketError } from "../socketError.js"
import { findBinary } from "./binary.js"
import { sharedKey, socketPath } from "./socketPath.js"
import { spawnProcess } from "./spawnProcess.js"
import { stopOtherProtocol, stopTimeout } from "./stopProcess.js"

/** All the packages of Glyria.js have the same version, and so does the executable. */
const { version } = createRequire(import.meta.url)("../../package.json") as { version: string }

/** A start fails while another bot is starting the process, or while an old one is leaving. */
const retryTime = 2_000
const retryDelay = 50

/** Options of {@link GlyriaProcess}. */
export interface GlyriaProcessOptions {
  /** Folder of the bot project. Bots of the same folder share one process. */
  directory: string
}

/**
 * The process that runs the gateway and REST modules of a bot project. It outlives the bot, and
 * stops by itself after 60 seconds without any connection.
 *
 * @example
 * ```ts
 * import { GlyriaProcess } from "@glyria/socket"
 *
 * const glyria = new GlyriaProcess({ directory: process.cwd() })
 * const socket = await glyria.open()
 * ```
 */
export class GlyriaProcess {
  readonly #directory: string
  #starting: Promise<void> | undefined

  constructor(options: GlyriaProcessOptions) {
    this.#directory = options.directory
  }

  /**
   * Opens a connection with the process, after starting it if needed. A running process of another
   * version of Glyria.js is replaced.
   *
   * @throws {@link SocketError} `binary_missing`, `start_failed`, or `untrusted` when something else
   * than Glyria listens in its place
   */
  readonly open: OpenSocket = async (options = {}) => {
    const path = socketPath(this.#directory)
    const { file, key } = sharedKey()
    let started = false
    let deadline: number | undefined
    for (;;) {
      const found = await this.#connect(path, { ...options, key })
      if (found instanceof SocketClient) return found
      if (started && found === "replaced") {
        throw new SocketError(
          "start_failed",
          `The Glyria executable ${findBinary()} is not version ${version}. Reinstall the packages of Glyria.js, or rebuild the executable of GLYRIA_BINARY with this version.`,
        )
      }
      const binary = findBinary()
      if (started && Date.now() > deadline!) {
        throw new SocketError("start_failed", `Glyria started but cannot be reached at ${path}.`)
      }
      try {
        await this.#start(binary, path, file)
        started = true
        deadline = Date.now() + retryTime
      } catch (error) {
        deadline ??= Date.now() + retryTime
        if (Date.now() > deadline) throw error
        await delay(retryDelay)
      }
    }
  }

  /**
   * Stops the process, if it runs. Resolves once its Discord session is closed.
   *
   * @throws {@link SocketError} `stop_failed` or `untrusted`
   */
  async stop(): Promise<void> {
    const path = socketPath(this.#directory)
    const { key } = sharedKey()
    const deadline = Date.now() + stopTimeout
    for (;;) {
      let client: SocketClient
      try {
        client = await SocketClient.connect(path, { key })
      } catch (error) {
        const protocol = otherProtocol(error)
        if (protocol === undefined) return
        await stopOtherProtocol(path, protocol, key)
        continue
      }
      await requestStop(client)
      if (Date.now() > deadline) {
        throw new SocketError("stop_failed", `The Glyria process at ${path} did not stop.`)
      }
      await delay(retryDelay)
    }
  }

  /**
   * Connects to a running process of our version. Returns `"replaced"` after stopping one of
   * another version, and `undefined` when none answers.
   */
  async #connect(
    path: string,
    options: SocketClientOptions & { key: Uint8Array },
  ): Promise<SocketClient | "replaced" | undefined> {
    // The connection with a process about to be replaced must not reach the callbacks.
    let accepted = false
    try {
      const client = await SocketClient.connect(path, {
        ...options,
        onClose: (error) => {
          if (accepted) options.onClose?.(error)
        },
      })
      if (client.serverVersion === version) {
        accepted = true
        return client
      }
      await requestStop(client)
    } catch (error) {
      const protocol = otherProtocol(error)
      if (protocol === undefined) return undefined
      await stopOtherProtocol(path, protocol, options.key)
    }
    return "replaced"
  }

  /** Simultaneous calls of {@link open} share one start. */
  #start(binary: string, path: string, keyFile: string): Promise<void> {
    this.#starting ??= spawnProcess(binary, path, keyFile).finally(
      () => (this.#starting = undefined),
    )
    return this.#starting
  }
}

const requestStop = async (client: SocketClient): Promise<void> => {
  // The process can leave before answering, or be stopped by another bot at the same time.
  const signal = AbortSignal.timeout(stopTimeout)
  await client.request("process.stop", undefined, { signal }).catch(() => undefined)
  client.close()
}

/**
 * The protocol of a process that uses another one, and `undefined` when none answers. A process
 * that cannot prove it is Glyria is an error: starting another one would not help.
 */
const otherProtocol = (error: unknown): number | undefined => {
  if (!(error instanceof SocketError) || error.code === "untrusted") throw error
  return (error.data as { protocol: number } | undefined)?.protocol
}
