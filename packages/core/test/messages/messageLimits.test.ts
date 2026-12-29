import type { APIMessageTopLevelComponent } from "discord-api-types/v10"
import { ComponentType, MessageFlags } from "discord-api-types/v10"
import { describe, expect, it } from "vitest"
import { toEditMessageRequest, toMessageRequest } from "../../src/messages/messageBody.js"
import { checkComponents } from "../../src/messages/messageLimits.js"

const text = (content: string, id?: number): APIMessageTopLevelComponent => ({
  type: ComponentType.TextDisplay,
  content,
  ...(id !== undefined && { id }),
})
const texts = (count: number) =>
  Array.from({ length: count }, () => ({ type: ComponentType.TextDisplay as const, content: "a" }))
const container = (count: number): APIMessageTopLevelComponent => ({
  type: ComponentType.Container,
  components: texts(count),
})
const row = (customId: string): APIMessageTopLevelComponent => ({
  type: ComponentType.ActionRow,
  components: [{ type: ComponentType.Button, style: 1, custom_id: customId, label: "a" }],
})
const rows = (count: number) => Array.from({ length: count }, (_, index) => row(String(index)))

describe("limits of a message", () => {
  it("allows 2000 characters of content, emojis counting once", async () => {
    await expect(toMessageRequest("🔥".repeat(2000))).resolves.toBeDefined()
    await expect(toMessageRequest("a".repeat(2001))).rejects.toThrow("limit is 2000")
    await expect(toEditMessageRequest("a".repeat(2001))).rejects.toThrow("limit is 2000")
  })

  it("allows 10 embeds sharing 6000 characters", async () => {
    const small = Array.from({ length: 11 }, () => ({ title: "a" }))
    await expect(toMessageRequest({ embeds: small })).rejects.toThrow("limit is 10")
    const long = { description: "a".repeat(3000), footer: { text: "b" } }
    await expect(toMessageRequest({ embeds: [long, long] })).rejects.toThrow("6002")
    await expect(toEditMessageRequest({ embeds: [long, long] })).rejects.toThrow("6000")
  })

  it("allows 40 components, nested ones included", async () => {
    await expect(toMessageRequest({ components: [container(39)] })).resolves.toBeDefined()
    await expect(toMessageRequest({ components: [container(40)] })).rejects.toThrow("41 comp")
    await expect(toEditMessageRequest({ components: [container(40)] })).rejects.toThrow("limit")
  })

  it("allows 5 action rows in a classic message", async () => {
    const content = "a"
    await expect(toMessageRequest({ content, components: rows(6) })).rejects.toThrow("5")
    await expect(toEditMessageRequest({ content, components: rows(6) })).rejects.toThrow("5")
    // Without any content, the message is made of components.
    await expect(toMessageRequest({ components: rows(6) })).resolves.toBeDefined()
    await expect(toEditMessageRequest({ components: rows(6) })).resolves.toBeDefined()
  })

  it("requires unique IDs and 4000 characters of text at most", async () => {
    const twice = [row("go"), row("go")]
    await expect(toMessageRequest({ content: "a", components: twice })).rejects.toThrow(
      'customId "go"',
    )
    await expect(toMessageRequest({ components: [text("a", 1), text("b", 1)] })).rejects.toThrow(
      "id 1",
    )
    const long = text("a".repeat(2001))
    await expect(toMessageRequest({ components: [long, long] })).rejects.toThrow("4000")
  })

  it("refuses content in the edit of a message made of components", async () => {
    await expect(toEditMessageRequest("a", MessageFlags.IsComponentsV2)).rejects.toThrow("content")
  })

  it("leaves unknown components to Discord", () => {
    const unknown = { type: 999, custom_id: "a", components: texts(50) }
    expect(checkComponents("Message", [unknown, unknown])).toBe(0)
  })
})
