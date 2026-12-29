import { MemoryStore } from "@glyria/core"
import { FakeGateway, fakeCommandInteraction, fakeMember, fakeUser } from "@glyria/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { PaginateOptions } from "../../src/index.js"
import { GlyriaCommand, embed } from "../../src/index.js"
import type { TestBot } from "../harness.js"
import { buttonIds, clickOn, settle, startBot, styledText } from "../harness.js"

afterEach(() => vi.useRealTimers())

const someoneElse = { member: { ...fakeMember({ user: fakeUser({ id: "9" }) }), permissions: "8" } }

const list = (pages: string[], options?: PaginateOptions) =>
  new GlyriaCommand()
    .setName("list")
    .setDescription("d")
    .execute((ctx) => ctx.paginate(pages, options))

/** Starts the same bot again, on the same gateway and store. */
const restart = async ({ bot, gateway, store }: TestBot, command: GlyriaCommand<object>) => {
  await bot.stop({ keepSession: true })
  return startBot([command], { gateway, store })
}

describe("ctx.paginate()", () => {
  it("moves between pages, even after a restart", async () => {
    const command = list(["One", "Two", "Three"])
    const first = await startBot([command], { gateway: new FakeGateway({ repeated: 5 }) })
    await first.send(fakeCommandInteraction("list"))
    const [sent] = first.calls
    expect(styledText(sent)).toBe("One")
    await first.send(clickOn(sent, 2))
    expect(first.calls[1]).toMatchObject({ name: "update" })
    expect(styledText(first.calls[1])).toBe("Two")

    const second = await restart(first, command)
    await settle()
    // The gateway repeats what it is not sure the bot received: nothing must happen twice.
    expect(second.calls).toEqual([])
    await second.send(clickOn(first.calls[1], 2))
    expect(styledText(second.calls[0])).toBe("Three")
    expect(second.errors).toEqual([])
  })

  it("refuses other users", async () => {
    const { send, calls } = await startBot([list(["One", "Two"])])
    await send(fakeCommandInteraction("list"))
    await send(clickOn(calls[0], 2, someoneElse))
    expect(calls[1]).toMatchObject({ name: "reply", data: { flags: 64 } })
    expect(styledText(calls[1])).toContain("Only <@")
  })

  it("disables the buttons and explains when it expired", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 0 })
    const { send, calls, errors } = await startBot([list(["One", "Two"], { timeout: "1m" })])
    await send(fakeCommandInteraction("list"))
    vi.setSystemTime(60_001)
    await send(clickOn(calls[0], 2))
    expect(calls.slice(1).map(({ name }) => name)).toEqual(["update", "followUp"])
    const [row] = calls[1]?.data.components as { components: { disabled: boolean }[] }[]
    expect(row?.components.every(({ disabled }) => disabled)).toBe(true)
    expect(styledText(calls[2])).toContain("no longer active")
    expect(errors).toEqual([])
  })

  it("has no buttons for one page, and refuses none", async () => {
    const one = await startBot([list(["One"])])
    await one.send(fakeCommandInteraction("list"))
    expect(one.calls[0]?.data.components ?? []).toEqual([])
    const none = await startBot([list([])])
    await none.send(fakeCommandInteraction("list"))
    expect(String(none.errors[0])).toContain("at least one page")
  })

  it("accepts messages made with the builders", async () => {
    const command = new GlyriaCommand()
      .setName("list")
      .setDescription("d")
      .execute((ctx) => ctx.paginate(["One", { embeds: [embed({ title: "Two" })] }]))
    const { send, calls } = await startBot([command])
    await send(fakeCommandInteraction("list"))
    await send(clickOn(calls[0], 2))
    expect(calls[1]?.data.embeds).toEqual([{ title: "Two" }])
  })
})

describe("ctx.confirm()", () => {
  const reset = (onConfirm = vi.fn()) => ({
    onConfirm,
    command: new GlyriaCommand()
      .setName("reset")
      .setDescription("d")
      .addStringOption((o) => o.setName("what").setDescription("d").setRequired())
      .execute((ctx) => ctx.confirm(`Reset ${ctx.options.what}?`, { danger: true }))
      .onConfirm(async (ctx) => {
        onConfirm(ctx.options.what)
        await ctx.success("Done")
      }),
  })
  const use = fakeCommandInteraction("reset", {
    data: {
      id: "1",
      name: "reset",
      type: 1,
      options: [{ type: 3, name: "what", value: "scores" }],
    } as never,
  })

  it("runs onConfirm() with the options, after a restart, in the same message", async () => {
    const { command, onConfirm } = reset()
    const first = await startBot([command])
    await first.send(use)
    expect(styledText(first.calls[0])).toBe("Reset scores?")
    const second = await restart(first, command)
    await second.send(clickOn(first.calls[0], 0))
    expect(onConfirm).toHaveBeenCalledWith("scores")
    expect(second.calls).toMatchObject([{ name: "update", data: { components: [] } }])
    expect(styledText(second.calls[0])).toBe("Done")
  })

  it("runs once when the user clicks twice, even on two copies of the bot", async () => {
    const { command, onConfirm } = reset()
    const store = new MemoryStore()
    const first = await startBot([command], { store })
    const second = await startBot([command], { store })
    await first.send(use)
    const click = clickOn(first.calls[0], 0)
    await Promise.all([first.send(click), first.send(click), second.send(click)])
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect([...first.errors, ...second.errors]).toEqual([])
  })

  it("cancels, and refuses other users", async () => {
    const { command, onConfirm } = reset()
    const { send, calls } = await startBot([command])
    await send(use)
    await send(clickOn(calls[0], 0, someoneElse))
    expect(calls[1]).toMatchObject({ name: "reply", data: { flags: 64 } })
    await send(clickOn(calls[0], 1))
    expect(calls[2]).toMatchObject({ name: "update", data: { components: [] } })
    expect(styledText(calls[2])).toBe("Cancelled.")
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it("checks the permissions again", async () => {
    const { command, onConfirm } = reset()
    const guarded = command.requirePermissions(["BanMembers"])
    const { send, calls } = await startBot([guarded])
    await send({ ...use, member: { ...fakeMember(), permissions: "4" } })
    expect(buttonIds(calls[0])).toHaveLength(2)
    await send(clickOn(calls[0], 0))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(styledText(calls.at(-1))).toContain("Ban Members")
  })
})
