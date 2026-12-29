import { toMessageRequest } from "@glyria/core"
import { describe, expect, it } from "vitest"
import { embed } from "../../../src/messages/embed/embed.js"

describe("embed", () => {
  it("builds every part", () => {
    const built = embed({
      title: "T",
      description: "D",
      url: "https://a.b",
      color: 0xff0000,
      timestamp: new Date(0),
      author: { name: "A", iconUrl: "attachment://a.png" },
      footer: { text: "F" },
      image: "https://a.b/i.png",
      thumbnail: "https://a.b/t.png",
      fields: [{ name: "n", value: "v", inline: true }],
    })
    expect(built.toJSON()).toEqual({
      title: "T",
      description: "D",
      url: "https://a.b",
      color: 0xff0000,
      timestamp: "1970-01-01T00:00:00.000Z",
      author: { name: "A", icon_url: "attachment://a.png" },
      footer: { text: "F" },
      image: { url: "https://a.b/i.png" },
      thumbnail: { url: "https://a.b/t.png" },
      fields: [{ name: "n", value: "v", inline: true }],
    })
  })

  it("checks each limit", () => {
    const field = { name: "n", value: "v" }
    expect(() => embed({ title: "x".repeat(257) }).toJSON()).toThrow("256")
    expect(() => embed({ description: "x".repeat(4097) }).toJSON()).toThrow("4096")
    expect(() => embed({ fields: Array.from({ length: 26 }, () => field) }).toJSON()).toThrow("25")
    expect(() => embed({ fields: [{ name: "n", value: " " }] }).toJSON()).toThrow("value")
    expect(() => embed({ footer: { text: "x".repeat(2049) } }).toJSON()).toThrow("2048")
    expect(() => embed({ timestamp: "soon" }).toJSON()).toThrow("not a date")
    expect(() => embed({}).toJSON()).toThrow("empty")
  })

  it("shares 6000 characters between the embeds of a message", async () => {
    const long = embed({ description: "x".repeat(3001) })
    await expect(toMessageRequest({ embeds: [long, long] })).rejects.toThrow("6000")
  })

  it("counts an emoji as one character", () => {
    expect(() => embed({ title: "🔥".repeat(256) }).toJSON()).not.toThrow()
  })
})
