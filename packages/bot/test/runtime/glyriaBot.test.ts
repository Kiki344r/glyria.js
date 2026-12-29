import { MemoryStore, RestError } from "@glyria/core"
import { FakeGateway, FakeRest, SlowCache, fakeCommandInteraction } from "@glyria/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GlyriaBot, GlyriaCommand, HandlerError } from "../../src/index.js"
import { settle, startBot, styledText } from "../harness.js"

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const command = (execute: Parameters<GlyriaCommand["execute"]>[0], name = "test") =>
  new GlyriaCommand().setName(name).setDescription("d").execute(execute)

describe("errors", () => {
  it("tells everything to the developer, and nothing to the user", async () => {
    const cause = new Error("password is hunter2")
    const { send, calls, errors } = await startBot([
      command(() => {
        throw cause
      }),
    ])
    await send(fakeCommandInteraction("test"))
    expect(calls).toMatchObject([{ name: "reply", data: { flags: 64 } }])
    expect(JSON.stringify(calls)).not.toContain("hunter2")
    expect(errors[0]).toBeInstanceOf(HandlerError)
    expect(errors[0]).toMatchObject({ message: "/test failed: password is hunter2", cause })
  })

  it("replaces loading() with the error", async () => {
    const { send, calls } = await startBot([
      command(async (ctx) => {
        await ctx.loading("Working…")
        throw new Error("oops")
      }),
    ])
    await send(fakeCommandInteraction("test"))
    expect(calls.map(({ name }) => name)).toEqual(["reply", "edit @original"])
    expect(styledText(calls[1])).toBe("Something went wrong. Try again later.")
  })

  it("explains the errors of Discord about interactions", async () => {
    const { send, rest, errors } = await startBot([command((ctx) => ctx.reply("ok"))])
    rest.on("POST", "/interactions/:id/:token/callback", (request) => {
      throw new RestError({
        method: request.method,
        path: request.path,
        status: 404,
        body: { code: 10062, message: "Unknown interaction" },
      })
    })
    await send(fakeCommandInteraction("test"))
    expect(errors).toHaveLength(1)
    expect(String(errors[0])).toContain("during 3 seconds")
  })

  it("explains a command that only Discord knows", async () => {
    const { send, calls, errors } = await startBot([])
    await send(fakeCommandInteraction("old"))
    expect(String(errors[0])).toContain("run `glyria deploy`")
    expect(styledText(calls[0])).toBe("This command is no longer available.")
  })

  it("prints errors when the bot has no error event", async () => {
    const print = vi.spyOn(console, "error").mockImplementation(() => {})
    const cause = new Error("oops")
    const gateway = new FakeGateway()
    const rest = new FakeRest().on("POST", "/interactions/:id/:token/callback", () => ({}))
    const handlers = [
      command(() => {
        throw cause
      }),
    ]
    const config = { store: new MemoryStore() }
    await new GlyriaBot({ config, handlers, gateway, rest, token: "token" }).start()
    await gateway.emit("INTERACTION_CREATE", fakeCommandInteraction("test"))
    await settle()
    expect(print.mock.calls).toEqual([["/test failed: oops\n", cause]])
  })
})

describe("definitions", () => {
  it("refuses commands that Discord would refuse, or that do nothing", async () => {
    await expect(startBot([command(() => {}, "Bad Name")])).rejects.toThrow("Discord would refuse")
    const empty = new GlyriaCommand().setName("a").setDescription("d")
    await expect(startBot([empty])).rejects.toThrow("/a does nothing")
    await expect(startBot([command(() => {}), command(() => {})])).rejects.toThrow("Two commands")
  })
})

it("responds without waiting for a slow cache", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  const config = { cache: new SlowCache(10_000), intents: ["Guilds" as const] }
  const { send, calls } = await startBot([command((ctx) => ctx.reply("ok"))], { config })
  await send(fakeCommandInteraction("test"))
  expect(calls.map(({ name }) => name)).toEqual(["reply"])
})

describe("stop()", () => {
  it("lets the running handlers finish", async () => {
    let finish = (): void => {}
    const { bot, start, calls } = await startBot([
      command(async (ctx) => {
        await new Promise<void>((resolve) => (finish = resolve))
        await ctx.reply("ok")
      }),
    ])
    await start(fakeCommandInteraction("test"))
    await settle()
    let stopped = false
    const stop = bot.stop({ keepSession: true }).then(() => (stopped = true))
    await settle()
    expect(stopped).toBe(false)
    finish()
    await stop
    expect(calls.map(({ name }) => name)).toEqual(["reply"])
  })

  it("does not wait forever", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { bot, start } = await startBot([command(() => new Promise(() => {}))])
    await start(fakeCommandInteraction("test"))
    await settle()
    const stop = bot.stop()
    await settle()
    await vi.advanceTimersByTimeAsync(10_000)
    await stop
    expect(warn.mock.calls.at(-1)?.[0]).toContain("1 handler(s) did not finish")
  })
})
