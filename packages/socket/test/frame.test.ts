import { describe, expect, it } from "vitest"
import { encodeFrame, FrameKind, FrameReader } from "../src/frame.js"

const encode = (...args: Parameters<typeof encodeFrame>) => Buffer.concat(encodeFrame(...args))

describe("frames", () => {
  it("has the same bytes as the Go side", () => {
    // Same layout as in go/internal/socket/socket_test.go.
    const bytes = encode(FrameKind.Request, 7, { a: 1 }, [new Uint8Array([0xff, 0xfe])])
    expect(bytes.toString("hex")).toBe(
      "00000012" + "02" + "00000007" + "00000007" + "7b2261223a317d" + "fffe",
    )
  })

  it("reads frames cut anywhere", () => {
    const bytes = Buffer.concat([
      encode(FrameKind.Event, 0, { name: "é" }),
      encode(FrameKind.Response, 4_294_967_295),
      encode(FrameKind.Response, 2, null, [new Uint8Array([1]), new Uint8Array([2])]),
    ])
    for (let size = 1; size <= bytes.length; size++) {
      const reader = new FrameReader()
      const frames = []
      for (let start = 0; start < bytes.length; start += size) {
        reader.push(bytes.subarray(start, start + size))
        for (let frame = reader.next(); frame; frame = reader.next()) {
          frames.push([frame.kind, frame.id, frame.json, [...frame.binary]])
        }
      }
      expect(frames).toEqual([
        [6, 0, { name: "é" }, []],
        [3, 4_294_967_295, undefined, []],
        [3, 2, null, [1, 2]],
      ])
    }
  })

  it.each(["ffffffff0200000001" + "00000000", "000000090200000001" + "00000001"])(
    "refuses the broken header %s",
    (header) => {
      const reader = new FrameReader()
      reader.push(Buffer.from(header, "hex"))
      expect(() => reader.next()).toThrow("Invalid frame")
    },
  )
})
