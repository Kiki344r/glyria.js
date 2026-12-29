import { describe, expect, it } from "vitest"
import { actionRow } from "../../../src/messages/components/actionRow.js"
import { button } from "../../../src/messages/components/button.js"
import { userSelect } from "../../../src/messages/components/entitySelects.js"
import { menuItem, overflowMenu } from "../../../src/messages/components/overflowMenu.js"

const go = button({ customId: "go", label: "Go" })

describe("actionRow", () => {
  it("holds buttons and overflow menus, or one select", () => {
    const menu = overflowMenu({ components: [menuItem({ customId: "k", label: "Kick" })] })
    expect(
      actionRow(go, menu)
        .toJSON()
        .components.map(({ type }) => type),
    ).toEqual([2, 25])
    expect(actionRow(userSelect({ customId: "u" })).toJSON().components).toHaveLength(1)
  })

  it("checks its size", () => {
    expect(() => actionRow().toJSON()).toThrow("at least 1")
    expect(() => actionRow(go, go, go, go, go, go).toJSON()).toThrow("limit is 5")
  })

  it("does not mix a select with buttons", () => {
    // @ts-expect-error a select takes a whole row
    const mixed = actionRow(go, userSelect({ customId: "u" }))
    expect(() => mixed.toJSON()).toThrow("its own")
  })

  it("limits overflow menus", () => {
    const item = (id: number) => menuItem({ customId: String(id), label: "a" })
    const items = Array.from({ length: 5 }, (_, i) => item(i))
    const more = Array.from({ length: 4 }, (_, i) => item(i + 5))
    expect(() => overflowMenu({ components: items }, { components: more }).toJSON()).toThrow(
      "limit is 8",
    )
    expect(() => overflowMenu().toJSON()).toThrow("groups")
    expect(() => menuItem({ customId: "a", label: "x".repeat(81) }).toJSON()).toThrow("80")
    expect(menuItem({ style: "link", url: "https://a.b", label: "Docs" }).toJSON()).toEqual({
      type: 26,
      style: 3,
      url: "https://a.b",
      label: "Docs",
    })
  })
})
