import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { SocketError } from "./socketError.js"

/*
 * The token of the bot goes through the socket, and another user of the machine can create a pipe or
 * a socket under the name that the bot expects. So both sides prove that they know a random key,
 * which only the user can read:
 *
 *   bot    -> hello { protocol, nonce }
 *   server -> hello { protocol, version, nonce, proof of the nonce of the bot }
 *   bot    -> hello { proof of the nonce of the server }, followed at once by its requests
 *
 * The bot sends nothing but its first hello until the server has proved itself, so whoever takes the
 * name can only make the bot fail. A proof depends on the side that gives it and on the address, so
 * it cannot be sent back, or obtained from the process of another project. The last step protects
 * the process from a bot without the key, which the permissions of the socket already refuse.
 *
 * Not protected: programs of the same user, which can read the key, and the traffic is not
 * encrypted, since it never leaves the machine. The Go side is go/internal/socket/key.go.
 */

export const createNonce = (): string => randomBytes(32).toString("hex")

export const prove = (
  key: Uint8Array,
  role: "glyria server" | "glyria bot",
  address: string,
  nonce: string,
): string => createHmac("sha256", key).update(`${role}\0${address}\0${nonce}`).digest("hex")

/** Content of a hello frame. */
export interface Hello {
  protocol?: number
  version?: string
  nonce?: string
  proof?: string
}

/**
 * Checks the hello of the server, and returns the proof to send back.
 *
 * @throws {@link SocketError} `untrusted`
 */
export const answerServer = (
  key: Uint8Array,
  address: string,
  sentNonce: string,
  { nonce, proof }: Hello,
): Hello => {
  const expected = Buffer.from(prove(key, "glyria server", address, sentNonce))
  const received = Buffer.from(typeof proof === "string" ? proof : "")
  const trusted = received.length === expected.length && timingSafeEqual(received, expected)
  if (!trusted || typeof nonce !== "string") {
    throw new SocketError(
      "untrusted",
      `The process listening at ${address} cannot prove that it is Glyria, so nothing was sent to it. Another user or program may be using this name: stop it, then start the bot again.`,
    )
  }
  return { proof: prove(key, "glyria bot", address, nonce) }
}
