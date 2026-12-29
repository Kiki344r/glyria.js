import { ChannelType } from "discord-api-types/v10"
import { describe, expect, it } from "vitest"
import {
  channelSelect,
  mentionableSelect,
  roleSelect,
  userSelect,
} from "../../../src/messages/components/entitySelects.js"
import { stringSelect } from "../../../src/messages/components/stringSelect.js"

const options = [
  { label: "Ant", value: "ant" },
  { label: "Bee", value: "bee" },
]

describe("select menus", () => {
  it("builds each kind", () => {
    expect(stringSelect({ customId: "s", options }).toJSON()).toEqual({
      type: 3,
      custom_id: "s",
      options,
    })
    expect(userSelect({ customId: "u", defaultUsers: ["1"] }).toJSON()).toEqual({
      type: 5,
      custom_id: "u",
      default_values: [{ id: "1", type: "user" }],
    })
    expect(roleSelect({ customId: "r", maxValues: 3 }).toJSON()).toEqual({
      type: 6,
      custom_id: "r",
      max_values: 3,
    })
    const both = mentionableSelect({
      customId: "m",
      maxValues: 2,
      defaultUsers: ["1"],
      defaultRoles: ["2"],
    })
    expect(both.toJSON()).toMatchObject({
      type: 7,
      default_values: [
        { id: "1", type: "user" },
        { id: "2", type: "role" },
      ],
    })
    const channels = channelSelect({ customId: "c", channelTypes: [ChannelType.GuildText] })
    expect(channels.toJSON()).toEqual({ type: 8, custom_id: "c", channel_types: [0] })
  })

  it("checks options and value ranges", () => {
    const many = Array.from({ length: 26 }, (_, i) => ({ label: "a", value: String(i) }))
    expect(() => stringSelect({ customId: "s", options: many }).toJSON()).toThrow("limit is 25")
    expect(() => stringSelect({ customId: "s", options: [] }).toJSON()).toThrow("at least 1")
    expect(() =>
      stringSelect({ customId: "s", options: [options[0]!, options[0]!] }).toJSON(),
    ).toThrow('value "ant"')
    expect(() => stringSelect({ customId: "s", options, minValues: 2 }).toJSON()).toThrow(
      "Raise `maxValues`",
    )
    expect(() =>
      stringSelect({ customId: "s", options, minValues: 3, maxValues: 3 }).toJSON(),
    ).toThrow("only 2 options")
    expect(() => userSelect({ customId: "u", maxValues: 26 }).toJSON()).toThrow("maxValues")
    expect(() => userSelect({ customId: "u", defaultUsers: ["1", "2"] }).toJSON()).toThrow(
      "default values",
    )
    expect(() => userSelect({ customId: "u", placeholder: "x".repeat(151) }).toJSON()).toThrow(
      "150",
    )
  })
})
