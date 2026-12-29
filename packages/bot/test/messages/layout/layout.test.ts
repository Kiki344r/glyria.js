import type { MessageOptions } from "@glyria/core"
import { toMessageRequest } from "@glyria/core"
import { describe, expect, it } from "vitest"
import { actionRow } from "../../../src/messages/components/actionRow.js"
import { button } from "../../../src/messages/components/button.js"
import { collapsible } from "../../../src/messages/layout/collapsible.js"
import {
  file,
  mediaGallery,
  separator,
  textDisplay,
  thumbnail,
} from "../../../src/messages/layout/content.js"
import { container } from "../../../src/messages/layout/container.js"
import { section } from "../../../src/messages/layout/section.js"
import { withId } from "../../../src/messages/shared/withId.js"

const pick = button({ customId: "pick", label: "Pick" })
const texts = (count: number) => Array.from({ length: count }, () => textDisplay("a"))

describe("message layout", () => {
  it("builds nested components that core sends as components v2", async () => {
    const options: MessageOptions = {
      components: [
        container(
          { accentColor: "#5865F2", spoiler: true },
          textDisplay("# Hello!"),
          separator({ spacing: "large", divider: false }),
          section({ accessory: pick }, textDisplay("Choose")),
          mediaGallery({ url: "https://a.b/c.png", description: "A" }),
          file({ url: "attachment://a.txt" }),
          actionRow(button({ customId: "ok", label: "Ok", style: "success" })),
        ),
      ],
    }
    const { body } = await toMessageRequest(options)
    expect(body.flags).toBe(1 << 15)
    expect(body.components?.[0]).toMatchObject({
      type: 17,
      accent_color: 0x5865f2,
      spoiler: true,
      components: [
        { type: 10, content: "# Hello!" },
        { type: 14, spacing: 2, divider: false },
        { type: 9, accessory: { type: 2 }, components: [{ type: 10 }] },
        { type: 12, items: [{ media: { url: "https://a.b/c.png" }, description: "A" }] },
        { type: 13, file: { url: "attachment://a.txt" } },
        { type: 1 },
      ],
    })
  })

  it("accepts a container without options, thumbnails, collapsibles and ids", () => {
    expect(container(textDisplay("a")).toJSON()).toEqual({
      type: 17,
      components: [{ type: 10, content: "a" }],
    })
    expect(thumbnail({ url: "https://a.b", size: "small" }).toJSON()).toEqual({
      type: 11,
      media: { url: "https://a.b" },
      size: 4,
    })
    const folded = collapsible({ label: "Fixes", components: [textDisplay("a")] })
    expect(withId(folded, 7).toJSON()).toMatchObject({
      type: 24,
      id: 7,
      items: [{ label: "Fixes" }],
    })
  })

  it("checks each element", () => {
    expect(() => section({ accessory: pick }).toJSON()).toThrow("at least 1")
    expect(() => section({ accessory: pick }, ...texts(4)).toJSON()).toThrow("limit is 3")
    expect(() => mediaGallery().toJSON()).toThrow("at least 1")
    expect(() => textDisplay("").toJSON()).toThrow("required")
    expect(() => container().toJSON()).toThrow("empty")
    expect(() => container({ accentColor: "blue" }, textDisplay("a")).toJSON()).toThrow("#5865F2")
    // @ts-expect-error only uploaded files
    expect(() => file({ url: "https://a.b" }).toJSON()).toThrow("attachment://")
    expect(() => thumbnail({ url: "a", description: "x".repeat(1025) }).toJSON()).toThrow("1024")
    expect(() => collapsible().toJSON()).toThrow("at least 1")
    expect(() => collapsible({ label: "a", components: [] }).toJSON()).toThrow("at least 1")
    expect(() => withId(textDisplay("a"), 1.5).toJSON()).toThrow("whole number")
  })

  it("is checked as a whole when sent", async () => {
    const row = actionRow(pick)
    const twice = section({ accessory: pick }, textDisplay("a"))
    await expect(toMessageRequest({ components: [row, twice] })).rejects.toThrow('customId "pick"')
    await expect(toMessageRequest({ components: [container(...texts(40))] })).rejects.toThrow(
      "41 components",
    )
  })

  it("makes invalid nesting a type error", () => {
    const inner = container(textDisplay("a"))
    const picture = thumbnail({ url: "https://a.b" })
    const folded = collapsible({ label: "a", components: [textDisplay("a")] })
    const invalid = () => {
      // @ts-expect-error no container in a container
      container(inner)
      // @ts-expect-error a button needs an action row
      container(pick)
      // @ts-expect-error a thumbnail is only an accessory
      const options: MessageOptions = { components: [picture] }
      expect(options).toBeDefined()
      // @ts-expect-error a section holds texts only
      section({ accessory: pick }, separator())
      // @ts-expect-error a text is not an accessory
      section({ accessory: textDisplay("a") }, textDisplay("a"))
      // @ts-expect-error no collapsible in a collapsible
      collapsible({ label: "a", components: [folded] })
      // @ts-expect-error no container in a collapsible
      collapsible({ label: "a", components: [inner] })
      // @ts-expect-error a row holds interactive components
      actionRow(textDisplay("a"))
    }
    expect(invalid).toBeTypeOf("function")
  })
})
