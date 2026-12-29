/** Kinds of frames. The Go side is go/internal/socket: any change must be made on both sides. */
export const FrameKind = {
  Hello: 1,
  Request: 2,
  Response: 3,
  Error: 4,
  Cancel: 5,
  Event: 6,
} as const

/** Changes whenever the two sides would no longer understand each other. */
export const protocolVersion = 1

/** Length (4 bytes), kind (1), request ID (4) and JSON length (4). */
const headerSize = 13
/** The length does not count its own 4 bytes. */
const lengthSize = 4
const maxFrameSize = 512 * 1024 * 1024

/** A message received from the Go side. */
export interface Frame {
  kind: number
  id: number
  /** `undefined` when the frame has no JSON. */
  json: unknown
  binary: Uint8Array
}

/** Encodes a frame as a list of buffers, so that files are not copied. */
export const encodeFrame = (
  kind: number,
  id: number,
  json?: unknown,
  binary: readonly Uint8Array[] = [],
): Uint8Array[] => {
  const text = json === undefined ? "" : JSON.stringify(json)
  const jsonLength = Buffer.byteLength(text)
  const length = binary.reduce(
    (total, part) => total + part.byteLength,
    headerSize - lengthSize + jsonLength,
  )
  if (length > maxFrameSize) throw new RangeError("The request is larger than 512 MiB.")
  const head = Buffer.allocUnsafe(headerSize + jsonLength)
  head.writeUInt32BE(length, 0)
  head.writeUInt8(kind, 4)
  head.writeUInt32BE(id, 5)
  head.writeUInt32BE(jsonLength, 9)
  head.write(text, headerSize)
  return [head, ...binary]
}

/** Rebuilds frames from the chunks of a socket. */
export class FrameReader {
  #chunks: Buffer[] = []
  #size = 0
  /** Bytes needed before anything can be read. Avoids joining the chunks of a large frame early. */
  #needed = headerSize

  push(chunk: Buffer): void {
    this.#chunks.push(chunk)
    this.#size += chunk.length
  }

  /** Reads the next frame, or `undefined` until more chunks arrive. */
  next(): Frame | undefined {
    if (this.#size < this.#needed) return undefined
    const data = this.#chunks.length === 1 ? this.#chunks[0]! : Buffer.concat(this.#chunks)
    this.#chunks = [data]
    const length = data.readUInt32BE(0)
    const jsonLength = data.readUInt32BE(9)
    const jsonEnd = headerSize + jsonLength
    const end = lengthSize + length
    if (length > maxFrameSize || jsonEnd > end) throw new Error("Invalid frame.")
    this.#needed = end
    if (this.#size < end) return undefined

    this.#chunks = end === data.length ? [] : [data.subarray(end)]
    this.#size -= end
    this.#needed = headerSize
    return {
      kind: data.readUInt8(4),
      id: data.readUInt32BE(5),
      json: jsonLength ? JSON.parse(data.toString("utf8", headerSize, jsonEnd)) : undefined,
      binary: data.subarray(jsonEnd, end),
    }
  }
}
