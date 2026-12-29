import { GatewayFatalError } from "@glyria/core"
import { expect, it } from "vitest"

it.each([4004, 4010, 4011, 4012, 4013, 4014])("explains close code %i", (code) => {
  const error = new GatewayFatalError(code, 2)
  expect(error).toMatchObject({ name: "GatewayFatalError", closeCode: code, shardId: 2 })
  expect(error.message).not.toContain("Discord closed the connection.")
  expect(error.message).toContain(`(shard 2, close code ${code})`)
})

it("still reports a close code it does not know", () => {
  expect(new GatewayFatalError(4999, 0).message).toContain("4999")
})
