import { fakeButtonInteraction, fakeCommandInteraction, fakeMessage } from "@glyria/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { CommandContext } from "../../src/index.js"
import {
  GlyriaCommand,
  GlyriaComponent,
  label,
  modal,
  radioGroup,
  textDisplay,
  textInput,
} from "../../src/index.js"
import { settle, startBot, styledText } from "../harness.js"

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const run = async (handler: (ctx: CommandContext) => unknown) => {
  const command = new GlyriaCommand().setName("test").setDescription("d").execute(handler)
  const test = await startBot([command], { config: { theme: { successColor: "#010203" } } })
  await test.send(fakeCommandInteraction("test"))
  return { ...test, names: test.calls.map(({ name }) => name) }
}

const click = async (handler: Parameters<GlyriaComponent<"button", "b">["execute"]>[0]) => {
  const test = await startBot([new GlyriaComponent().setId("b").execute(handler)])
  await test.send(fakeButtonInteraction("b", { message: fakeMessage({ components: [] }) }))
  return { ...test, names: test.calls.map(({ name }) => name) }
}

describe("a command", () => {
  it("replies, then edits the last message or sends new ones", async () => {
    const { names, calls, errors } = await run(async (ctx) => {
      await ctx.success("Saved")
      await ctx.edit("Saved again")
      await ctx.reply("Second")
      await ctx.edit("Second edited")
      await ctx.delete()
    })
    expect(errors).toEqual([])
    const id = "900000000000000001"
    expect(names).toEqual(["reply", "edit @original", "followUp", `edit ${id}`, `delete ${id}`])
    expect(calls[0]?.data.embeds).toEqual([{ description: "Saved", color: 0x010203 }])
    expect(calls[1]?.data.embeds).toEqual([{ description: "Saved again", color: 0x010203 }])
    expect(calls[3]?.data.content).toBe("Second edited")
  })

  it("replaces loading() with the next styled reply, in the same message", async () => {
    const { names, calls } = await run(async (ctx) => {
      await ctx.loading("Working…")
      await ctx.loading("Almost…")
      await ctx.success("Done")
    })
    expect(names).toEqual(["reply", "edit @original", "edit @original"])
    expect(calls.map(styledText)).toEqual(["Working…", "Almost…", "Done"])
  })

  it("keeps loading() below a followUp()", async () => {
    const { names } = await run(async (ctx) => {
      await ctx.loading("Working…")
      await ctx.followUp("News")
      await ctx.success("Done")
    })
    expect(names).toEqual(["reply", "followUp", "edit @original"])
  })

  it("sends a new message when Discord cannot turn loading() into it", async () => {
    const { names, calls } = await run(async (ctx) => {
      await ctx.loading("Working…")
      await ctx.error("Only for you", { ephemeral: true })
    })
    expect(names).toEqual(["reply", "delete @original", "followUp"])
    expect(calls[2]?.data.flags).toBe(64)
  })

  it("keeps responses in order when they are not awaited", async () => {
    const { names } = await run((ctx) => {
      void ctx.reply("one")
      void ctx.reply("two")
    })
    expect(names).toEqual(["reply", "followUp"])
  })

  it("explains what cannot be done", async () => {
    const problems: string[] = []
    await run(async (ctx) => {
      await ctx.edit("x").catch((error: Error) => problems.push(error.message))
      await ctx.reply("ok")
      await ctx
        .showModal(modal({ customId: "m", title: "M" }, textDisplay("Hello")))
        .catch((error: Error) => problems.push(error.message))
      await ctx.confirm("Sure?").catch((error: Error) => problems.push(error.message))
    })
    expect(problems).toEqual([
      expect.stringContaining("nothing to edit yet"),
      expect.stringContaining("must be the first response"),
      expect.stringContaining(".onConfirm("),
    ])
  })

  it("opens a modal made with the builders", async () => {
    const { names, calls, errors } = await run(async (ctx) => {
      await ctx.showModal(
        modal(
          { customId: "feedback", title: "Feedback" },
          label({ label: "Message" }, textInput({ customId: "message" })),
          label(
            { label: "Kind" },
            radioGroup({
              customId: "kind",
              options: [
                { label: "Bug", value: "bug" },
                { label: "Idea", value: "idea" },
              ],
            }),
          ),
        ),
      )
    })
    expect(errors).toEqual([])
    expect(names).toEqual(["showModal"])
    expect(calls[0]?.data).toMatchObject({ title: "Feedback", custom_id: "feedback" })
  })

  it("warns when it finishes without a response", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { names } = await run(() => {})
    expect(names).toEqual([])
    expect(warn.mock.calls[0]?.[0]).toContain("/test finished without a response")
  })
})

describe("a slow handler", () => {
  const useSlow = async (handler: (ctx: CommandContext) => Promise<unknown>, wait: number) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const command = new GlyriaCommand()
      .setName("test")
      .setDescription("d")
      .execute(async (ctx) => {
        await new Promise((resolve) => setTimeout(resolve, wait))
        await handler(ctx)
      })
    const test = await startBot([command])
    await test.send(fakeCommandInteraction("test"))
    await vi.advanceTimersByTimeAsync(1_999)
    const early = test.calls.length
    await vi.advanceTimersByTimeAsync(wait)
    await settle()
    return { ...test, early, names: test.calls.map(({ name }) => name) }
  }

  it("makes Discord wait after 2 seconds, then replaces the wait", async () => {
    const { names, early } = await useSlow((ctx) => ctx.success("Done"), 5_000)
    expect(early).toBe(0)
    expect(names).toEqual(["defer", "edit @original"])
  })

  it("does not defer when it responded before", async () => {
    const { names } = await useSlow((ctx) => ctx.reply("Done"), 1_000)
    expect(names).toEqual(["reply"])
  })

  it("explains why showModal() comes too late", async () => {
    const form = modal({ customId: "m", title: "M" }, textDisplay("Hello"))
    const { errors } = await useSlow((ctx) => ctx.showModal(form), 5_000)
    expect(String(errors[0])).toContain("within 2 seconds")
  })

  it("removes the wait of a command that says nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const { names } = await useSlow(async () => {}, 5_000)
    expect(names).toEqual(["defer", "delete @original"])
  })
})

describe("a component", () => {
  it("is acknowledged when it says nothing", async () => {
    expect((await click(() => {})).names).toEqual(["deferUpdate"])
  })

  it("updates its message, then replies next to it", async () => {
    const { names } = await click(async (ctx) => {
      await ctx.update("Closed")
      await ctx.success("You closed it", { ephemeral: true })
    })
    expect(names).toEqual(["update", "followUp"])
  })

  it("does not replace its message with reply(), and can delete it", async () => {
    expect((await click((ctx) => ctx.reply("Hi"))).names).toEqual(["reply"])
    expect((await click((ctx) => ctx.delete())).names).toEqual(["deferUpdate", "delete @original"])
  })
})
