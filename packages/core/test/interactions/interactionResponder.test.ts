import type { GlyriaClient } from "@glyria/core"
import { InteractionResponder, MessageFlags } from "@glyria/core"
import type { FakeRest } from "@glyria/testing"
import { fakeCommandInteraction, fakeIds, fakeMessage } from "@glyria/testing"
import { inspect } from "node:util"
import { beforeEach, describe, expect, it } from "vitest"
import { connectBot } from "../connect.js"

const callback = `/interactions/${fakeIds.interaction}/interaction-token/callback`
const webhook = `/webhooks/${fakeIds.bot}/interaction-token`

describe("InteractionResponder", () => {
  let client: GlyriaClient
  let rest: FakeRest
  let responder: InteractionResponder

  beforeEach(async () => {
    ;({ client, rest } = await connectBot())
    responder = new InteractionResponder(
      client,
      fakeCommandInteraction("ping", { id: fakeIds.interaction }),
    )
    rest
      .on("POST", "/interactions/:id/:token/callback", ({ query }) =>
        query?.["with_response"] ? { resource: { message: fakeMessage() } } : undefined,
      )
      .on("POST", "/webhooks/:id/:token", () => fakeMessage())
      .on("PATCH", "/webhooks/:id/:token/messages/:message", () => fakeMessage())
      .on("GET", "/webhooks/:id/:token/messages/:message", () => fakeMessage())
      .on("DELETE", "/webhooks/:id/:token/messages/:message", () => undefined)
  })

  it("replies, and returns the message with its guild", async () => {
    const file = { name: "a.txt", data: "a" }
    const message = await responder.reply({ content: "Pong", ephemeral: true, files: [file] })
    expect(message.guildId).toBe(fakeIds.guild)
    expect(rest.requests[0]).toMatchObject({
      method: "POST",
      path: callback,
      query: { with_response: true },
      body: { type: 4, data: { content: "Pong", flags: MessageFlags.Ephemeral } },
      files: [{ name: "a.txt" }],
    })
  })

  it("sends the other first responses", async () => {
    await responder.defer({ ephemeral: true })
    await responder.update("New text")
    await responder.deferUpdate()
    await responder.showModal({ toJSON: () => ({ custom_id: "m", title: "M", components: [] }) })
    await responder.autocomplete([{ name: "A", value: "a" }])
    await responder.launchActivity()
    expect(rest.requests.map(({ body }) => body)).toMatchObject([
      { type: 5, data: { flags: 64 } },
      { type: 7, data: { content: "New text" } },
      { type: 6 },
      { type: 9, data: { custom_id: "m" } },
      { type: 8, data: { choices: [{ name: "A", value: "a" }] } },
      { type: 12 },
    ])
  })

  it("changes its responses, from any process", async () => {
    const { id, application_id, token } = fakeCommandInteraction("ping")
    const other = new InteractionResponder(client, { id, application_id, token })
    await other.editReply("Done")
    await other.fetchReply()
    await other.deleteReply()
    await other.followUp({ content: "More", ephemeral: true })
    await other.editFollowUp("5", "Changed")
    await other.deleteFollowUp("5")
    expect(rest.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `PATCH ${webhook}/messages/@original`,
      `GET ${webhook}/messages/@original`,
      `DELETE ${webhook}/messages/@original`,
      `POST ${webhook}`,
      `PATCH ${webhook}/messages/5`,
      `DELETE ${webhook}/messages/5`,
    ])
    expect(rest.requests[3]?.body).toMatchObject({ flags: 64 })
  })

  it("never shows the token", () => {
    expect(inspect(responder, { depth: 5 })).not.toContain("interaction-token")
  })
})
