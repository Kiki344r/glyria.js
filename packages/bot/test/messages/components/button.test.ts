import { describe, expect, it } from "vitest"
import { button } from "../../../src/messages/components/button.js"

describe("button", () => {
  it("builds a secondary button by default", () => {
    expect(button({ customId: "go", label: "Go" }).toJSON()).toEqual({
      type: 2,
      style: 2,
      custom_id: "go",
      label: "Go",
    })
  })

  it("builds link and premium buttons", () => {
    expect(button({ style: "link", url: "https://a.b", emoji: "🔥" }).toJSON()).toEqual({
      type: 2,
      style: 5,
      url: "https://a.b",
      emoji: { name: "🔥" },
    })
    expect(button({ style: "premium", skuId: "1" }).toJSON()).toEqual({
      type: 2,
      style: 6,
      sku_id: "1",
    })
  })

  it("reads a custom emoji as written in a message", () => {
    expect(button({ customId: "a", emoji: "<a:party:123>" }).toJSON()).toMatchObject({
      emoji: { id: "123", name: "party", animated: true },
    })
  })

  it("checks the limits and names the button", () => {
    expect(() => button({ customId: "go", label: "x".repeat(81) }).toJSON()).toThrow(
      'Button "go": `label` has 81 characters, the limit is 80',
    )
    expect(() => button({ customId: "x".repeat(101), label: "a" }).toJSON()).toThrow("customId")
    expect(() => button({ customId: "go" }).toJSON()).toThrow("`label` or an `emoji`")
    expect(() => button({ style: "link", url: "x".repeat(513), label: "a" }).toJSON()).toThrow(
      "512",
    )
  })

  it("rejects fields of another style, in types and at run time", () => {
    // @ts-expect-error a link button has no customId
    const link = button({ style: "link", url: "https://a.b", customId: "a", label: "a" })
    // @ts-expect-error a primary button has no url
    const primary = button({ style: "primary", url: "https://a.b", customId: "a", label: "a" })
    // @ts-expect-error a premium button has no label
    const premium = button({ style: "premium", skuId: "1", label: "a" })
    for (const invalid of [link, primary, premium]) expect(() => invalid.toJSON()).toThrow()
  })
})
