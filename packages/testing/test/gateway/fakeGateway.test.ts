import type { GatewayEvent, GatewayFatalError } from "@glyria/core"
import { FakeGateway } from "@glyria/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const options = { token: "token", intents: 0 }

describe("FakeGateway", () => {
  let events: GatewayEvent[]
  let errors: GatewayFatalError[]
  const handlers = {
    event: (event: GatewayEvent) => void events.push(event),
    fatal: (error: GatewayFatalError) => void errors.push(error),
  }

  beforeEach(() => {
    events = []
    errors = []
  })
  afterEach(() => void vi.useRealTimers())

  it("delivers a copy of the event, later, with its shard", async () => {
    const gateway = new FakeGateway({ shardCount: 2 })
    expect(await gateway.connect(options, handlers)).toMatchObject({ shardCount: 2 })
    const data = { id: "1", missing: undefined }
    const emitted = gateway.emit("MESSAGE_CREATE", data, 1)
    expect(events).toHaveLength(2)
    await emitted
    expect(events.slice(2)).toStrictEqual([
      { shardId: 1, name: "MESSAGE_CREATE", data: { id: "1" } },
    ])
  })

  it("keeps events in order while the bot restarts", async () => {
    const gateway = new FakeGateway()
    await gateway.connect(options, handlers)
    await gateway.detach()
    events = []
    expect(gateway.online).toBe(true)
    await gateway.emit("FIRST", {})
    await gateway.emit("SECOND", {})
    expect(events).toEqual([])
    await gateway.connect(options, handlers)
    expect(events.map((event) => event.name)).toEqual(["FIRST", "SECOND"])
  })

  it("drops only the interactions that expired during a restart", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const gateway = new FakeGateway()
    await gateway.connect(options, handlers)
    await gateway.detach()
    events = []
    await gateway.emit("INTERACTION_CREATE", { id: "old" })
    await gateway.emit("MESSAGE_CREATE", { id: "old" })
    vi.setSystemTime(Date.now() + 3_001)
    await gateway.emit("INTERACTION_CREATE", { id: "new" })
    await gateway.connect(options, handlers)
    expect(events.map(({ name, data }) => [name, data])).toEqual([
      ["MESSAGE_CREATE", { id: "old" }],
      ["INTERACTION_CREATE", { id: "new" }],
    ])
  })

  it("records commands and refuses unknown shards", async () => {
    const gateway = new FakeGateway()
    const command = { op: 31, d: { guild_ids: ["1"] } } as const
    const payload = { ...command, d: { guild_ids: [...command.d.guild_ids] } }
    await expect(gateway.send(0, payload)).rejects.toThrow("connect() first")
    await gateway.connect(options, handlers)
    await gateway.send(0, payload)
    expect(gateway.sent).toEqual([{ shardId: 0, command }])
    await expect(gateway.send(1, payload)).rejects.toThrow("Shard 1 does not exist")
  })

  it("sends READY before connect() resolves, only for a new session", async () => {
    const guildIds = ["200000000000000000", "4194304"]
    const gateway = new FakeGateway({ shardCount: 2, guildIds })
    const connected = gateway.connect(options, handlers).then(() => events.length)
    expect(await connected).toBe(2)
    expect(events).toMatchObject([
      { shardId: 0, name: "READY", data: { guilds: [{ id: guildIds[0], unavailable: true }] } },
      { shardId: 1, name: "READY", data: { guilds: [{ id: guildIds[1], unavailable: true }] } },
    ])
    await gateway.detach()
    await gateway.connect(options, handlers)
    expect(events).toHaveLength(2)
  })

  it("can send the last events again after a restart", async () => {
    const gateway = new FakeGateway({ repeated: 1 })
    await gateway.connect(options, handlers)
    await gateway.emit("FIRST", {})
    await gateway.emit("SECOND", {})
    await gateway.detach()
    events = []
    await gateway.emit("THIRD", {})
    await gateway.connect(options, handlers)
    expect(events.map(({ name }) => name)).toEqual(["SECOND", "THIRD"])
  })

  it("passes warnings on", async () => {
    const warnings: string[] = []
    const gateway = new FakeGateway()
    await gateway.connect(options, { ...handlers, warning: (message) => warnings.push(message) })
    await gateway.warn("Waiting 2 hours")
    expect(warnings).toEqual(["Waiting 2 hours"])
  })

  it("goes offline after a fatal error or a disconnect", async () => {
    const gateway = new FakeGateway()
    await gateway.connect(options, handlers)
    await gateway.fail(4014)
    expect(errors).toMatchObject([{ closeCode: 4014, shardId: 0 }])
    await expect(gateway.emit("MESSAGE_CREATE", {})).rejects.toThrow("offline")
    await gateway.connect(options, handlers)
    await gateway.disconnect()
    expect(gateway.online).toBe(false)
  })
})
