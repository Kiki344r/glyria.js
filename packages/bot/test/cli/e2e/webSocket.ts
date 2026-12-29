import { createHash } from "node:crypto"
import type { IncomingMessage } from "node:http"
import type { Duplex } from "node:stream"

const opcodes = { text: 1, binary: 2, close: 8, ping: 9, pong: 10 }

/** The server side of a WebSocket, with only what a fake Discord needs. */
export class ServerSocket {
  onMessage: (text: string) => void = () => undefined
  onClose: (code: number) => void = () => undefined
  readonly #stream: Duplex
  #buffer = Buffer.alloc(0)

  constructor(request: IncomingMessage, stream: Duplex) {
    this.#stream = stream
    const accept = createHash("sha1")
      .update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64")
    stream.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    )
    stream.on("data", (chunk: Buffer) => {
      this.#buffer = Buffer.concat([this.#buffer, chunk])
      while (this.#read());
    })
    stream.on("error", () => undefined)
  }

  send(data: Uint8Array, opcode = opcodes.binary): void {
    const size = data.byteLength
    const head = Buffer.alloc(size < 126 ? 2 : 4)
    head[0] = 0x80 | opcode
    if (size < 126) head[1] = size
    else {
      head[1] = 126
      head.writeUInt16BE(size, 2)
    }
    this.#stream.write(Buffer.concat([head, data]))
  }

  destroy(): void {
    this.#stream.destroy()
  }

  /** Reads a frame of the client, which are always masked and never fragmented here. */
  #read(): boolean {
    const buffer = this.#buffer
    if (buffer.length < 2) return false
    const short = buffer[1]! & 0x7f
    const start = short === 126 ? 4 : 2
    if (buffer.length < start) return false
    const size = short === 126 ? buffer.readUInt16BE(2) : short
    const end = start + 4 + size
    if (buffer.length < end) return false
    const mask = buffer.subarray(start, start + 4)
    const data = Buffer.from(buffer.subarray(start + 4, end))
    for (let index = 0; index < size; index++) data[index]! ^= mask[index % 4]!
    this.#buffer = buffer.subarray(end)
    const opcode = buffer[0]! & 0x0f
    if (opcode === opcodes.text) this.onMessage(data.toString())
    else if (opcode === opcodes.ping) this.send(data, opcodes.pong)
    else if (opcode === opcodes.close) {
      this.send(data, opcodes.close)
      this.#stream.end()
      this.onClose(size >= 2 ? data.readUInt16BE(0) : 1005)
    }
    return true
  }
}
