import { describe, expect, it } from "vitest"
import { answerServer, prove } from "../src/proof.js"

const key = new Uint8Array(32).fill(7)

describe("proofs", () => {
  it("has the same bytes as the Go side", () => {
    // Same values as in go/internal/socket/key_test.go.
    expect(prove(key, "glyria server", "/tmp/a.sock", "0011")).toBe(
      "db2db73b76e1e6335d049115ea38f0aa5e6f0cb42a340b10566a3f516ef18a7f",
    )
  })

  it("answers a server that knows the key", () => {
    const proof = prove(key, "glyria server", "address", "mine")
    expect(answerServer(key, "address", "mine", { nonce: "theirs", proof })).toEqual({
      proof: prove(key, "glyria bot", "address", "theirs"),
    })
  })

  it.each([
    ["has no proof", undefined],
    ["has another key", prove(new Uint8Array(32), "glyria server", "address", "mine")],
    ["answers an older nonce", prove(key, "glyria server", "address", "older")],
    ["is the process of another project", prove(key, "glyria server", "other", "mine")],
    ["sends back the proof of a bot", prove(key, "glyria bot", "address", "mine")],
  ])("refuses a server that %s", (_, proof) => {
    const hello = proof === undefined ? { nonce: "theirs" } : { nonce: "theirs", proof }
    expect(() => answerServer(key, "address", "mine", hello)).toThrow("nothing was sent")
  })
})
