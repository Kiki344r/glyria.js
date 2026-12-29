import { connect } from "node:net"
import { encodeFrame, FrameKind, FrameReader } from "../frame.js"
import { answerServer, createNonce, type Hello } from "../proof.js"

/** A process answers `process.stop` once its sessions are closed, which it gives 10 seconds. */
export const stopTimeout = 12_000

/**
 * Stops a process that uses another protocol, which {@link SocketClient} cannot talk to. Every
 * version must therefore keep the layout of the frames, the hellos and `process.stop`.
 *
 * @throws {@link SocketError} `untrusted`
 */
export const stopOtherProtocol = (path: string, protocol: number, key: Uint8Array): Promise<void> =>
  new Promise((resolve, reject) => {
    const socket = connect(path)
    const reader = new FrameReader()
    const nonce = createNonce()
    let greeted = false
    let failure: unknown
    const timer = setTimeout(() => socket.destroy(), stopTimeout)
    const send = (parts: Uint8Array[]): void => parts.forEach((part) => void socket.write(part))
    socket.on("error", () => undefined)
    socket.on("close", () => {
      clearTimeout(timer)
      if (failure) reject(failure)
      else resolve()
    })
    socket.on("data", (chunk: Buffer) => {
      reader.push(chunk)
      try {
        const frame = reader.next()
        if (!frame || greeted) return
        const answer = answerServer(key, path, nonce, frame.json as Hello)
        greeted = true
        send(encodeFrame(FrameKind.Hello, 0, answer))
        send(encodeFrame(FrameKind.Request, 1, { method: "process.stop" }))
      } catch (error) {
        failure = error
        socket.destroy()
      }
    })
    send(encodeFrame(FrameKind.Hello, 0, { protocol, nonce }))
  })
