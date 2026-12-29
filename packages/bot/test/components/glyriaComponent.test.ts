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
import {
  GlyriaCommand,
  GlyriaComponent,
  actionRow,
  button,
  channelSelect,
  checkbox,
  checkboxGroup,
  colorPicker,
  fileUpload,
  label,
  radioGroup,
  roleSelect,
  textDisplay,
  textInput,
} from "../../src/index.js"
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
  const options = ["a", "b"].map((value) => ({ value, label: value }))
  const form = () =>
    new GlyriaComponent()
      .setId("form")
      .setType("modal")
      .setFields([
        textDisplay("Hello"),
        label({ label: "Text" }, textInput({ customId: "text" })),
        label({ label: "Note" }, textInput({ customId: "note", required: false })),
        label({ label: "Plan" }, radioGroup({ customId: "plan", options, required: false })),
        label({ label: "Color" }, colorPicker({ customId: "color" })),
      ])
  const lists = () =>
    new GlyriaComponent()
      .setId("lists")
      .setType("modal")
      .setFields([
        label({ label: "Tags" }, checkboxGroup({ customId: "tags", options })),
        label({ label: "Ok" }, checkbox({ customId: "ok" })),
        label({ label: "Files" }, fileUpload({ customId: "files", required: true })),
        label({ label: "Roles" }, roleSelect({ customId: "roles", required: false })),
        label({ label: "Channels" }, channelSelect({ customId: "channels", required: false })),
      ])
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
    const seen: object[] = []
    const first = form().execute(async (ctx) => {
      expectTypeOf(ctx.fields).toEqualTypeOf<{
        readonly text: string
        readonly note: string | undefined
        readonly plan: string | undefined
        readonly color: number
      }>()
      // @ts-expect-error -- No field has this customId.
      void ctx.fields.nope
      seen.push(ctx.fields)
      await ctx.success("Thanks")
    })
    const second = lists().execute(async (ctx) => {
      expectTypeOf(ctx.fields).toEqualTypeOf<{
        readonly tags: string[]
        readonly ok: boolean
        readonly files: Attachment[]
        readonly roles: Role[]
        readonly channels: AnyChannel[]
      }>()
      seen.push(ctx.fields)
      await ctx.success("Thanks")
    })
    const { send, calls, errors } = await startBot([first, second])
    await send(submit("form", components.slice(0, 4)))
    await send(submit("lists", components.slice(4), resolved))
    expect(errors).toEqual([])
    expect(seen).toMatchObject([
      { text: "hello", note: undefined, plan: undefined, color: 255 },
      { tags: ["a"], ok: false, files: [{ id: "3" }], roles: [], channels: [] },
    ])
    expect(calls.map(({ name }) => name)).toEqual(["reply", "reply"])
  })

  it("refuses unknown options in a field", () => {
    // @ts-expect-error -- Written `required`.
    void textInput({ customId: "a", requird: false })
    // @ts-expect-error -- Not a field.
    void label({ label: "A" }, button({ customId: "a", label: "A" }))
  })

  it("says which field does not match its definition", async () => {
    const { send, errors } = await startBot([form().execute(() => {})])
    await send(submit("form", components.slice(1), resolved))
    expect(String(errors[0])).toContain('the field "text" is missing')
    await send(submit("form", [{ type: 23, custom_id: "text", value: true }]))
    expect(String(errors[1])).toContain("is not a textInput")
  })

  it("refuses wrong definitions", async () => {
    const wrong = new GlyriaComponent()
      .setId("a")
      .setFields([label({ label: "A" }, checkbox({ customId: "a" }))])
      .execute(() => {})
    await expect(startBot([wrong])).rejects.toThrow('.setType("modal")')
  })
})

describe("opening a modal", () => {
  const feedback = () =>
    new GlyriaComponent()
      .setId("feedback/:topic")
      .setType("modal")
      .setTitle("Feedback")
      .setFields([label({ label: "Message" }, textInput({ customId: "message" }))])
  const shown = {
    custom_id: "feedback/bot",
    title: "Feedback",
    components: [{ label: "Message", component: { custom_id: "message" } }],
  }
  const message = [{ type: 4, custom_id: "message", value: "hi" }]

  it.each([
    ["button", 2],
    ["menuItem", 26],
  ])("opens the form from a %s that has its custom ID, then reads it", async (_, type) => {
    const seen: unknown[] = []
    const form = feedback().execute((ctx) => {
      expectTypeOf(ctx.fields).toEqualTypeOf<{ readonly message: string }>()
      seen.push(ctx.params.topic, ctx.fields.message)
    })
    const { send, calls, errors } = await startBot([form])
    const customId = form.customId({ topic: "bot" })
    await send(click(customId, { component_type: type }))
    expect(calls).toMatchObject([{ name: "showModal", data: shown }])
    expect(seen).toEqual([])
    await send(submit(customId, message))
    expect(errors).toEqual([])
    expect(seen).toEqual(["bot", "hi"])
  })

  it("opens the same form from a command", async () => {
    const form = feedback().execute(() => {})
    const command = new GlyriaCommand()
      .setName("feedback")
      .setDescription("Send your opinion")
      .execute((ctx) => ctx.showModal(form.modal({ topic: "bot" })))
    const { send, calls } = await startBot([form, command])
    await send(fakeCommandInteraction("feedback"))
    expect(calls).toMatchObject([{ name: "showModal", data: shown }])
    expect(() => new GlyriaComponent().setId("a").modal()).toThrow("Add .setTitle()")
  })

  it("starts the cooldown when the form is sent, not when it opens", async () => {
    const execute = vi.fn()
    const { send, calls } = await startBot([feedback().setCooldown("1m").execute(execute)])
    await send(click("feedback/bot"))
    await send(submit("feedback/bot", message))
    expect(execute).toHaveBeenCalledTimes(1)
    await send(submit("feedback/bot", message))
    expect(execute).toHaveBeenCalledTimes(1)
    expect(calls[0]?.name).toBe("showModal")
  })

  it("does not open for a user who cannot send it", async () => {
    const form = feedback().requirePermissions(["BanMembers"])
    const { send, calls } = await startBot([form.execute(() => {})])
    await send(click("feedback/bot"))
    expect(calls.map(({ name }) => name)).toEqual(["reply"])
  })

  it("leaves the click to a button component with the same ID", async () => {
    const execute = vi.fn()
    const own = new GlyriaComponent().setId("feedback/:topic").setType("button").execute(execute)
    const { send, calls } = await startBot([feedback().execute(() => {}), own])
    await send(click("feedback/bot"))
    expect(execute).toHaveBeenCalledTimes(1)
    expect(calls.map(({ name }) => name)).not.toContain("showModal")
  })

  it("says what to add when the modal has no form", async () => {
    const form = new GlyriaComponent()
      .setId("form")
      .setType("modal")
      .execute(() => {})
    const { send, errors } = await startBot([form])
    await send(click("form"))
    expect(String(errors[0])).toContain("add .setTitle() and .setFields()")
  })

  it("checks the form at startup", async () => {
    const wrong = feedback().setTitle("x".repeat(46))
    await expect(startBot([wrong.execute(() => {})])).rejects.toThrow("title")
    const untyped = new GlyriaComponent().setId("a").setTitle("A")
    await expect(startBot([untyped.execute(() => {})])).rejects.toThrow('.setType("modal")')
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
