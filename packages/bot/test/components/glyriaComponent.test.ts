import type { AnyChannel, Attachment, Role } from "@glyria/core"
import { User } from "@glyria/core"
import {
  fakeButtonInteraction,
  fakeCommandInteraction,
  fakeMessage,
  fakeUser,
} from "@glyria/testing"
import { describe, expect, expectTypeOf, it, vi } from "vitest"
import type { GlyriaHandler } from "../../src/index.js"
import { GlyriaCommand, GlyriaComponent, actionRow, button } from "../../src/index.js"
import { startBot, styledText } from "../harness.js"

const click = (customId: string, data: object = {}) =>
  fakeButtonInteraction(customId, {
    data: { custom_id: customId, component_type: 2, ...data } as never,
  })

const submit = (customId: string, components: object[], resolved?: object) => ({
  ...fakeButtonInteraction(customId),
  type: 5,
  message: undefined,
  data: {
    custom_id: customId,
    components: components.map((component, id) => ({ type: 18, id, component })),
    resolved,
  },
})

describe("customId()", () => {
  const close = new GlyriaComponent().setId("ticket/:id/close").setType("button")

  it("creates and reads the same parameters, whatever they contain", async () => {
    const params: unknown[] = []
    close.execute((ctx) => {
      expectTypeOf(ctx.params).toEqualTypeOf<{ id: string }>()
      params.push(ctx.params.id)
    })
    const { send } = await startBot([close])
    for (const id of ["42", "a/b", "50%2F", "é"]) await send(click(close.customId({ id })))
    expect(params).toEqual(["42", "a/b", "50%2F", "é"])
  })

  it("fits in button()", () => {
    const row = actionRow(button({ customId: close.customId({ id: "42" }), label: "Close" }))
    expect(row.toJSON().components[0]).toMatchObject({ custom_id: "ticket/42/close" })
  })

  it("needs parameters only when the ID has some", () => {
    expect(new GlyriaComponent().setId("refresh").customId()).toBe("refresh")
    // @ts-expect-error -- The parameter is missing.
    expect(() => close.customId()).toThrow('needs a value for "id"')
    expect(() => close.customId({ id: "" })).toThrow('needs a value for "id"')
    expect(() => close.customId({ id: "x".repeat(100) })).toThrow("113 characters")
  })

  it.each([
    ["a//b", "empty part"],
    ["glyria/x", "kept for Glyria"],
    ["a/:", "without a name"],
    [":a/:a", "same parameter twice"],
    ["x".repeat(101), "100 characters"],
  ])("refuses the ID %s", (id, message) => {
    expect(() => new GlyriaComponent().setId(id)).toThrow(message)
  })
})

describe("select menus", () => {
  it("gives objects or texts", async () => {
    const seen: unknown[] = []
    const users = new GlyriaComponent()
      .setId("users/:team")
      .setType("userSelect")
      .execute((ctx) => {
        expectTypeOf(ctx.values).toEqualTypeOf<readonly User[]>()
        expectTypeOf(ctx.params).toEqualTypeOf<{ team: string }>()
        seen.push(ctx.values[0])
      })
    const texts = new GlyriaComponent()
      .setId("texts")
      .setType("stringSelect")
      .execute((ctx) => {
        expectTypeOf(ctx.values).toEqualTypeOf<readonly string[]>()
        seen.push(ctx.values)
      })
    expectTypeOf(users).toMatchTypeOf<GlyriaHandler>()
    const { send, errors } = await startBot([users, texts])
    const resolved = { users: { 1: fakeUser({ id: "1" }) } }
    await send(click("users/red", { component_type: 5, values: ["1"], resolved }))
    await send(click("texts", { component_type: 3, values: ["a", "b"] }))
    expect(errors).toEqual([])
    expect(seen).toEqual([expect.any(User), ["a", "b"]])
  })

  it("handles an item of an overflow menu", async () => {
    const execute = vi.fn()
    const item = new GlyriaComponent().setId("pin").setType("menuItem").execute(execute)
    const { send } = await startBot([item])
    await send(click("pin", { component_type: 26 }))
    expect(execute).toHaveBeenCalledTimes(1)
  })
})

describe("modals", () => {
  const form = () =>
    new GlyriaComponent().setId("form").setType("modal").setFields({
      text: "textInput",
      note: "textInput?",
      plan: "radioGroup?",
      color: "colorPicker",
      tags: "checkboxGroup",
      ok: "checkbox",
      files: "fileUpload",
      roles: "roleSelect",
      channels: "channelSelect",
    })
  const components = [
    { type: 4, custom_id: "text", value: "hello" },
    { type: 4, custom_id: "note", value: "" },
    { type: 21, custom_id: "plan", value: null },
    { type: 28, custom_id: "color", value: 255 },
    { type: 22, custom_id: "tags", values: ["a"] },
    { type: 23, custom_id: "ok", value: false },
    { type: 19, custom_id: "files", values: ["3"] },
    { type: 6, custom_id: "roles", values: [] },
    { type: 8, custom_id: "channels", values: [] },
  ]
  const resolved = {
    attachments: { 3: { id: "3", filename: "a", size: 1, url: "", proxy_url: "" } },
  }

  it("gives every field with its type", async () => {
    let fields: object = {}
    const component = form().execute(async (ctx) => {
      expectTypeOf(ctx.fields).toEqualTypeOf<{
        readonly text: string
        readonly note: string | undefined
        readonly plan: string | undefined
        readonly color: number
        readonly tags: string[]
        readonly ok: boolean
        readonly files: Attachment[]
        readonly roles: Role[]
        readonly channels: AnyChannel[]
      }>()
      fields = ctx.fields
      await ctx.success("Thanks")
    })
    const { send, calls, errors } = await startBot([component])
    await send(submit("form", components, resolved))
    expect(errors).toEqual([])
    expect(fields).toMatchObject({
      text: "hello",
      note: undefined,
      plan: undefined,
      color: 255,
      tags: ["a"],
      ok: false,
      files: [{ id: "3" }],
      roles: [],
    })
    expect(calls.map(({ name }) => name)).toEqual(["reply"])
  })

  it("says which field does not match its definition", async () => {
    const { send, errors } = await startBot([form().execute(() => {})])
    await send(submit("form", components.slice(1), resolved))
    expect(String(errors[0])).toContain('the field "text" is missing')
    await send(submit("form", [{ type: 23, custom_id: "text", value: true }]))
    expect(String(errors[1])).toContain("is not a textInput")
  })

  it("refuses wrong definitions", async () => {
    expect(() => new GlyriaComponent().setFields({ a: "text" as never })).toThrow("textInput")
    const wrong = new GlyriaComponent()
      .setId("a")
      .setFields({ a: "checkbox" })
      .execute(() => {})
    await expect(startBot([wrong])).rejects.toThrow('.setType("modal")')
  })
})

describe("finding a component", () => {
  it("prefers fixed parts to parameters", async () => {
    const seen: string[] = []
    const component = (id: string) => new GlyriaComponent().setId(id).execute(() => seen.push(id))
    const { send } = await startBot([
      component("ticket/:id"),
      component("ticket/new"),
      component("ticket/:id/:action"),
      component("ticket/:id/close"),
    ])
    for (const id of ["ticket/new", "ticket/1", "ticket/1/close", "ticket/1/open"]) {
      await send(click(id))
    }
    expect(seen).toEqual(["ticket/new", "ticket/:id", "ticket/:id/close", "ticket/:id/:action"])
  })

  it("refuses two components with the same clicks", async () => {
    const component = (id: string) => new GlyriaComponent().setId(id).execute(() => {})
    await expect(startBot([component("a/:x"), component("a/:y")])).rejects.toThrow("same clicks")
  })

  it("tells the developer how to handle an unknown one", async () => {
    const menu = new GlyriaComponent()
      .setId("a")
      .setType("stringSelect")
      .execute(() => {})
    const { send, errors, calls } = await startBot([menu])
    await send(click("b"))
    await send(click("a"))
    expect(String(errors[0])).toContain('.setId("b").setType("button")')
    expect(String(errors[1])).toContain('is a stringSelect: use .setType("button")')
    expect(calls.map(styledText)).toEqual(["This no longer works.", "This no longer works."])
  })

  it("leaves it to an interactionCreate event when there is one", async () => {
    const event: GlyriaHandler = {
      kind: "event",
      name: "interactionCreate",
      once: false,
      toListener: () => () => {},
    }
    const { send, errors, calls } = await startBot([event])
    await send(click("b"))
    expect([errors, calls]).toEqual([[], []])
  })
})

it("asks for a confirmation from a component, then has its parameters", async () => {
  const onConfirm = vi.fn()
  const component = new GlyriaComponent()
    .setId("delete/:id")
    .execute((ctx) => ctx.confirm("Sure?", { ephemeral: true }))
    .onConfirm((ctx) => {
      expectTypeOf(ctx.params).toEqualTypeOf<{ id: string }>()
      onConfirm(ctx.params.id)
    })
  const command = new GlyriaCommand()
    .setName("a")
    .setDescription("d")
    .execute(() => {})
  const { send, calls } = await startBot([component, command])
  await send(click("delete/7"))
  expect(calls[0]).toMatchObject({ name: "reply", data: { flags: 64 } })
  const { custom_id: yes } = (
    calls[0]?.data.components as unknown as { components: { custom_id: string }[] }[]
  )[0]!.components[0]!
  await send({ ...click(yes), message: fakeMessage({ ...calls[0]?.data, flags: 64 }) })
  expect(onConfirm).toHaveBeenCalledWith("7")
  expect(calls[1]?.name).toBe("update")
  await send(fakeCommandInteraction("a"))
})
