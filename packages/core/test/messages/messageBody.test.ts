import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { MessageFlags, toEditMessageRequest, toMessageRequest } from "@glyria/core"
import type { APIMessageTopLevelComponent } from "discord-api-types/v10"
import { describe, expect, it } from "vitest"

const text = { type: 10, content: "Hello" } as const
const row = { type: 1, components: [{ type: 2, style: 1, custom_id: "ok", label: "OK" }] } as const
const button = row as unknown as APIMessageTopLevelComponent
/** What Discord receives. */
const sent = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe("toMessageRequest", () => {
  it("only notifies the mentioned users by default", async () => {
    expect(sent(await toMessageRequest("@everyone <@1>"))).toEqual({
      body: {
        content: "@everyone <@1>",
        allowed_mentions: expect.objectContaining({ parse: ["users"] }) as unknown,
      },
    })
    const { body } = await toMessageRequest({ content: "<@1>", allowedMentions: false })
    expect(body.allowed_mentions?.parse).toEqual([])
  })

  it("converts every option", async () => {
    const { body } = await toMessageRequest({
      content: "Hi",
      embeds: [{ toJSON: () => ({ title: "Built" }) }, { title: "Raw" }],
      components: [button],
      replyTo: "5",
      silent: true,
      suppressEmbeds: true,
    })
    expect(body).toMatchObject({
      embeds: [{ title: "Built" }, { title: "Raw" }],
      components: [row],
      message_reference: { message_id: "5", fail_if_not_exists: false },
      flags: MessageFlags.SuppressNotifications | MessageFlags.SuppressEmbeds,
    })
  })

  it("detects layout components, and refuses what they do not accept", async () => {
    const { body } = await toMessageRequest({ components: [text] })
    expect(body.flags).toBe(MessageFlags.IsComponentsV2)
    await expect(toMessageRequest({ components: [text], content: "No" })).rejects.toThrow(
      "cannot have `content`",
    )
  })

  it("refuses an empty message", async () => {
    await expect(toMessageRequest("")).rejects.toThrow("The message is empty")
    await expect(toMessageRequest({ embeds: [] })).rejects.toThrow("The message is empty")
  })

  it("reads files from the disk or from memory", async () => {
    const folder = mkdtempSync(join(tmpdir(), "glyria-files-"))
    const path = join(folder, "cat.txt")
    writeFileSync(path, "meow")
    const { body, files } = await toMessageRequest({
      files: [
        { path, description: "A cat" },
        { name: "log.txt", data: "text", spoiler: true },
      ],
    })
    expect(files).toHaveLength(2)
    expect(files?.[0]?.name).toBe("cat.txt")
    expect(body.attachments).toMatchObject([{ id: 0, description: "A cat" }, { id: 1 }])
    rmSync(folder, { recursive: true })
    await expect(toMessageRequest({ files: [{ path }] })).rejects.toThrow(path)
  })
})

describe("toEditMessageRequest", () => {
  it("only changes what is given", async () => {
    expect(sent(await toEditMessageRequest({ content: null }))).toMatchObject({
      body: { content: null },
    })
    expect(sent((await toEditMessageRequest({ embeds: [] })).body)).not.toHaveProperty("content")
    expect(sent(await toEditMessageRequest({ suppressEmbeds: false }, 4 | 64))).toEqual({
      body: { flags: 64 },
    })
  })

  it("keeps the wanted attachments, and switches to layout components", async () => {
    const { body } = await toEditMessageRequest({ keepAttachments: ["9"] })
    expect(body.attachments).toEqual([{ id: "9" }])
    const layout = await toEditMessageRequest({ components: [text] }, MessageFlags.Ephemeral)
    expect(layout.body).toMatchObject({
      content: null,
      embeds: [],
      flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    })
  })
})
