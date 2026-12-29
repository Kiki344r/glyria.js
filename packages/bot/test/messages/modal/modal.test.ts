import type { APIModalInteractionResponseCallbackData } from "discord-api-types/v10"
import { describe, expect, expectTypeOf, it } from "vitest"
import { button } from "../../../src/messages/components/button.js"
import { userSelect } from "../../../src/messages/components/entitySelects.js"
import { textDisplay } from "../../../src/messages/layout/content.js"
import {
  checkbox,
  checkboxGroup,
  colorPicker,
  radioGroup,
} from "../../../src/messages/modal/choices.js"
import { fileUpload } from "../../../src/messages/modal/fileUpload.js"
import { label, modal } from "../../../src/messages/modal/modal.js"
import { textInput } from "../../../src/messages/modal/textInput.js"

const options = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
]
const header = { customId: "m", title: "Title" }
const field = (customId: string) => label({ label: "Name" }, textInput({ customId }))

describe("modal", () => {
  it("builds labels around every input", () => {
    const fields = [
      textInput({ customId: "t" }),
      userSelect({ customId: "u" }),
      fileUpload({ customId: "f", fileTypes: ["image", ".pdf"] }),
      radioGroup({ customId: "r", options }),
      checkboxGroup({ customId: "g", options }),
      checkbox({ customId: "c", default: true }),
      colorPicker({ customId: "p", default: "#5865F2" }),
    ]
    const types = fields.map((input) => label({ label: "a" }, input).toJSON().component.type)
    expect(types).toEqual([4, 5, 19, 21, 22, 23, 28])

    const built = modal(header, textDisplay("Hi"), field("name"))
    expectTypeOf(built.toJSON()).toEqualTypeOf<APIModalInteractionResponseCallbackData>()
    expect(built.toJSON()).toEqual({
      custom_id: "m",
      title: "Title",
      components: [
        { type: 10, content: "Hi" },
        { type: 18, label: "Name", component: { type: 4, custom_id: "name", style: 1 } },
      ],
    })
    expect(colorPicker({ customId: "p", default: "#5865F2" }).toJSON().default).toBe(5793266)
  })

  it("checks the modal and its labels", () => {
    expect(() => modal(header).toJSON()).toThrow("at least 1")
    const six = Array.from({ length: 6 }, (_, i) => field(String(i)))
    expect(() => modal(header, ...six).toJSON()).toThrow("limit is 5")
    expect(() => modal(header, field("a"), field("a")).toJSON()).toThrow('customId "a"')
    expect(() => modal({ customId: "m", title: "x".repeat(46) }, field("a")).toJSON()).toThrow("45")
    expect(() => label({ label: "x".repeat(46) }, checkbox({ customId: "c" })).toJSON()).toThrow(
      "45",
    )
    const disabled = userSelect({ customId: "u", disabled: true })
    expect(() => label({ label: "a" }, disabled).toJSON()).toThrow("disabled")
    const empty = userSelect({ customId: "u", minValues: 0 })
    expect(() => label({ label: "a" }, empty).toJSON()).toThrow("required: false")
    const optional = userSelect({ customId: "u", minValues: 0, required: false })
    expect(label({ label: "a" }, optional).toJSON().component).toMatchObject({ min_values: 0 })
  })

  it("checks each input", () => {
    expect(() => textInput({ customId: "t", maxLength: 4001 }).toJSON()).toThrow("4000")
    expect(() => textInput({ customId: "t", minLength: 5, maxLength: 4 }).toJSON()).toThrow(
      "minLength",
    )
    expect(() => textInput({ customId: "t", placeholder: "x".repeat(101) }).toJSON()).toThrow("100")
    expect(() => fileUpload({ customId: "f", maxValues: 11 }).toJSON()).toThrow("maxValues")
    expect(() => fileUpload({ customId: "f", minValues: 0 }).toJSON()).toThrow("required: false")
    // @ts-expect-error an extension starts with a dot
    expect(() => fileUpload({ customId: "f", fileTypes: ["pdf"] }).toJSON()).toThrow("file type")
    expect(() => radioGroup({ customId: "r", options: [options[0]!] }).toJSON()).toThrow(
      "at least 2",
    )
    const checked = options.map((option) => ({ ...option, default: true }))
    expect(() => radioGroup({ customId: "r", options: checked }).toJSON()).toThrow("only one")
    expect(() => checkboxGroup({ customId: "g", options: checked, maxValues: 1 }).toJSON()).toThrow(
      "default",
    )
    expect(() => checkboxGroup({ customId: "g", options, minValues: 3 }).toJSON()).toThrow(
      "maxValues",
    )
  })

  it("only takes labels and texts", () => {
    const invalid = () => {
      // @ts-expect-error an input needs a label
      modal(header, textInput({ customId: "t" }))
      // @ts-expect-error no button in a modal
      label({ label: "a" }, button({ customId: "b", label: "b" }))
    }
    expect(invalid).toBeTypeOf("function")
  })
})
