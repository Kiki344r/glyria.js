import type { GlyriaClient, Message } from "@glyria/core"
import { fakeGuildMessage } from "@glyria/testing"
import { expect, expectTypeOf, it, vi } from "vitest"
import type { GlyriaHandler } from "../../src/index.js"
import { GlyriaEvent } from "../../src/index.js"
import { settle, startBot } from "../harness.js"

const intents = { config: { intents: ["GuildMessages" as const] } }

it("receives the content of the event and the client", async () => {
  const seen: unknown[] = []
  const event = new GlyriaEvent().setName("messageCreate").execute(({ message, client }) => {
    expectTypeOf(message).toEqualTypeOf<Message>()
    expectTypeOf(client).toEqualTypeOf<GlyriaClient>()
    seen.push(message.content, client)
  })
  expectTypeOf(event).toMatchTypeOf<GlyriaHandler>()
  const { gateway, bot } = await startBot([event], intents)
  await gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ content: "hi" }))
  await settle()
  expect(seen).toEqual(["hi", bot.client])
})

it("stops after the first event with setOnce()", async () => {
  const execute = vi.fn()
  const event = new GlyriaEvent().setName("messageCreate").setOnce().execute(execute)
  const { gateway } = await startBot([event], intents)
  await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
  await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
  await settle()
  expect(execute).toHaveBeenCalledTimes(1)
})

it("reports the error of a listener with its event", async () => {
  const event = new GlyriaEvent().setName("messageCreate").execute(async () => {
    throw new Error("oops")
  })
  const { gateway, errors } = await startBot([event], intents)
  await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
  await settle()
  expect(String(errors[0])).toContain("The event messageCreate failed: oops")
})

it("refuses an event that is not complete", async () => {
  await expect(startBot([new GlyriaEvent()])).rejects.toThrow('setName("messageCreate")')
  await expect(startBot([new GlyriaEvent().setName("ready")])).rejects.toThrow(".execute(")
})

it("warns when an intent is missing", async () => {
  const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => {})
  await startBot([new GlyriaEvent().setName("messageCreate").execute(() => {})])
  expect(String(warn.mock.calls[0]?.[0])).toContain("GuildMessages")
  warn.mockRestore()
})
