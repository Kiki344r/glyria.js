import { inspect } from "node:util"
import type { ClientEvents, ErrorPayload, Message } from "@glyria/core"
import { GatewayFatalError, GatewayOpcodes, GlyriaClient } from "@glyria/core"
import { FakeGateway, FakeRest, fakeCommandInteraction, fakeGuildMessage } from "@glyria/testing"
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest"
import { connectBot, createBot } from "../connect.js"

describe("GlyriaClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("connects with the token and intents, then knows its user", async () => {
    const { client, gateway } = createBot({ intents: ["Guilds", "MessageContent"] })
    const connect = vi.spyOn(gateway, "connect")
    const ready = vi.fn()
    client.on("ready", ready)
    expect(client.status).toBe("idle")
    expect(() => client.user).toThrow("Await login() first")
    const login = client.login()
    expect(client.status).toBe("connecting")
    await login
    expect(client.status).toBe("ready")
    expect(connect.mock.calls[0]?.[0]).toEqual({ token: "token", intents: 1 | (1 << 15) })
    expect(client.user.username).toBe("glyria")
    expect(ready.mock.calls).toEqual([
      [
        {
          user: client.user,
          applicationId: client.applicationId,
          shardCount: 1,
        },
      ],
    ])
  })

  it("reads TOKEN from the environment, and says what to do without it", async () => {
    vi.stubEnv("TOKEN", "from-env")
    const gateway = new FakeGateway()
    const connect = vi.spyOn(gateway, "connect")
    const client = new GlyriaClient({ intents: [], gateway, rest: new FakeRest() })
    await client.login()
    expect(connect.mock.calls[0]?.[0].token).toBe("from-env")
    await client.destroy()
    vi.stubEnv("TOKEN", "")
    await expect(client.login()).rejects.toThrow("Set TOKEN in the environment")
    expect(client.status).toBe("idle")
    const wrong = createBot({ token: "Bot abc" })
    await expect(wrong.client.login()).rejects.toThrow('without "Bot "')
  })

  it("refuses an unknown intent and suggests the right one", () => {
    expect(() => createBot({ intents: ["GuildMessage" as "GuildMessages"] })).toThrow(
      "GuildMessages",
    )
  })

  it("never shows the token", () => {
    const { client } = createBot({ token: "very-secret" })
    expect(inspect(client, { depth: 10, showHidden: true })).not.toContain("very-secret")
    expect(JSON.stringify(client)).not.toContain("very-secret")
  })

  it("refuses to connect twice, and can connect again after destroy()", async () => {
    const { client, gateway } = await connectBot()
    await expect(client.login()).rejects.toThrow("already ready")
    await client.destroy()
    expect(gateway.online).toBe(false)
    await client.login()
    expect(client.status).toBe("ready")
  })

  it("reports a refusal of Discord, then lets the bot try again", async () => {
    const { client, gateway } = createBot()
    const refusal = new GatewayFatalError(4014, 0)
    vi.spyOn(gateway, "connect").mockRejectedValueOnce(refusal)
    await expect(client.login()).rejects.toBe(refusal)
    expect(client.status).toBe("idle")
    await client.login()
  })

  it("does not miss a refusal that comes just as the gateway is connected", async () => {
    const { client, gateway } = createBot()
    const connect = gateway.connect.bind(gateway)
    const refusal = new GatewayFatalError(4004, 0)
    vi.spyOn(gateway, "connect").mockImplementationOnce(async (options, handlers) => {
      const session = await connect(options, handlers)
      handlers.fatal(refusal)
      return session
    })
    await expect(client.login()).rejects.toBe(refusal)
    expect(client.status).toBe("idle")
  })

  it("stops a login in progress", async () => {
    const { client } = createBot()
    const ready = vi.fn()
    client.on("ready", ready)
    const login = expect(client.login()).rejects.toThrow("stopped before it could connect")
    await client.destroy()
    await login
    expect(ready).not.toHaveBeenCalled()
    expect(client.status).toBe("idle")
  })

  it("handles the events received before connect() resolves, after ready and in order", async () => {
    const { client, gateway } = createBot({}, { guildIds: ["200000000000000000"] })
    const order: string[] = []
    client.on("ready", () => order.push("ready"))
    client.on("shardReady", ({ guildIds }) => order.push(`shardReady ${guildIds.join()}`))
    client.on("messageCreate", ({ message }) => order.push(`${message.id} ${client.user.id}`))
    const login = client.login()
    void gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "1" }))
    void gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "2" }))
    await login
    await vi.waitFor(() => expect(order).toHaveLength(4))
    expect(order).toEqual([
      "ready",
      "shardReady 200000000000000000",
      `1 ${client.user.id}`,
      `2 ${client.user.id}`,
    ])
  })

  it("keeps the session with detach(), and gets the missed events after a restart", async () => {
    const { client, gateway, rest } = await connectBot({}, { repeated: 1 })
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "1" }))
    await client.detach()
    expect(gateway.online).toBe(true)
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage({ id: "2" }))

    const restarted = new GlyriaClient({
      token: "token",
      intents: ["GuildMessages"],
      gateway,
      rest,
    })
    const names: string[] = []
    restarted.on("ready", () => names.push("ready"))
    restarted.on("shardReady", () => names.push("shardReady"))
    restarted.on("messageCreate", ({ message }) => names.push(message.id))
    await restarted.login()
    // The first message comes twice, and READY is not sent again.
    expect(names).toEqual(["ready", "1", "2"])
  })

  it("sends every event through raw, known or not", async () => {
    const { client, gateway } = await connectBot()
    const raw = vi.fn()
    client.on("raw", raw)
    await gateway.emit("SOMETHING_NEW", { id: "1" })
    expect(raw.mock.calls).toEqual([
      [
        {
          shardId: 0,
          name: "SOMETHING_NEW",
          data: { id: "1" },
        },
      ],
    ])
  })

  it("reports what a listener throws, and keeps calling the others", async () => {
    const { client, gateway } = await connectBot()
    const errors: ErrorPayload[] = []
    const other = vi.fn()
    client.on("error", (payload) => errors.push(payload))
    client.on("messageCreate", () => {
      throw new Error("sync")
    })
    client.on("messageCreate", async () => {
      await Promise.resolve()
      throw new Error("async")
    })
    client.on("messageCreate", other)
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    await vi.waitFor(() => expect(errors).toHaveLength(2))
    expect(errors).toMatchObject([
      { error: { message: "sync" }, source: "listener", event: "messageCreate", shardId: 0 },
      { error: { message: "async" }, source: "listener", event: "messageCreate", shardId: 0 },
    ])
    expect(other).toHaveBeenCalledOnce()
  })

  it("prints errors and warnings nobody listens to", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const { client, gateway } = await connectBot()
    client.on("messageCreate", () => {
      throw new Error("lost?")
    })
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    expect(error.mock.calls[0]?.[0]).toContain('listener, "messageCreate"')
    await gateway.warn("Waiting 2 hours")
    expect(warn.mock.calls).toEqual([["Waiting 2 hours"]])

    const listener = vi.fn()
    client.on("warning", listener)
    await gateway.warn("Again")
    expect(listener.mock.calls).toEqual([[{ message: "Again" }]])
    expect(warn).toHaveBeenCalledOnce()

    // An error listener that fails cannot call itself forever.
    client.on("error", () => {
      throw new Error("worse")
    })
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    expect(error).toHaveBeenCalledTimes(2)
  })

  it("reports the end of the connection", async () => {
    const { client, gateway } = await connectBot()
    const errors = vi.fn()
    client.on("error", errors)
    await gateway.fail(4004)
    expect(client.status).toBe("idle")
    expect(errors.mock.calls).toEqual([
      [expect.objectContaining({ error: expect.any(GatewayFatalError), source: "gateway" })],
    ])
  })

  it("stops calling a listener after once() and off()", async () => {
    const { client, gateway } = await connectBot()
    const once = vi.fn()
    const removed = vi.fn()
    client.once("messageCreate", once).on("messageCreate", removed).off("messageCreate", removed)
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    await gateway.emit("MESSAGE_CREATE", fakeGuildMessage())
    expect(once).toHaveBeenCalledOnce()
    expect(removed).not.toHaveBeenCalled()
  })

  it("warns about a listener whose intent is missing", async () => {
    const warning = vi.spyOn(process, "emitWarning").mockImplementation(() => undefined)
    const { client } = createBot({ intents: ["GuildMessages"] })
    client.on("messageCreate", () => undefined)
    client.on("guildMemberAdd", () => undefined)
    await client.login()
    client.on("typingStart", () => undefined)
    expect(warning.mock.calls.map(([message]) => message)).toEqual([
      'The event "guildMemberAdd" needs "GuildMembers" in `intents`.',
      'The event "typingStart" needs "GuildMessageTyping" or "DirectMessageTyping" in `intents`.',
    ])
  })

  it("sends its presence to every shard, and again to a new session", async () => {
    const { client, gateway } = createBot({ presence: { status: "idle" } }, { shardCount: 2 })
    const connect = vi.spyOn(gateway, "connect")
    await client.login()
    expect(connect.mock.calls[0]?.[0].presence).toMatchObject({ status: "idle", activities: [] })
    expect(gateway.sent).toEqual([])
    await client.setPresence({ activity: { type: "custom", name: "Hi" } })
    await gateway.emit("READY", { user: { id: "1" }, guilds: [] }, 1)
    expect(gateway.sent.map(({ shardId, command }) => [shardId, command.op])).toEqual([
      [0, GatewayOpcodes.PresenceUpdate],
      [1, GatewayOpcodes.PresenceUpdate],
      [1, GatewayOpcodes.PresenceUpdate],
    ])
    expect(gateway.sent[0]?.command.d).toMatchObject({ activities: [{ type: 4, state: "Hi" }] })
  })

  it("finds the shard of a guild and sends it commands", async () => {
    const { client, gateway } = await connectBot({}, { shardCount: 4 })
    const guildId = String((6n << 22n) + 5n)
    expect(client.shardIdOf(guildId)).toBe(2)
    await client.sendCommand(2, {
      op: GatewayOpcodes.RequestGuildMembers,
      d: { guild_id: guildId, query: "", limit: 0 },
    })
    expect(gateway.sent[0]?.shardId).toBe(2)
  })

  it("follows the changes of its user", async () => {
    const { client, gateway } = await connectBot()
    await gateway.emit("USER_UPDATE", { ...client.user.raw, username: "renamed" })
    expect(client.user.username).toBe("renamed")
  })

  it("types the events", () => {
    const { client } = createBot()
    client.on("messageCreate", (event) => {
      expectTypeOf(event.message).toEqualTypeOf<Message>()
      expectTypeOf(event.shardId).toBeNumber()
    })
    // @ts-expect-error -- unknown event
    client.on("messageCreated", () => undefined)
    expectTypeOf<ClientEvents["guildCreate"]["joined"]>().toBeBoolean()
    expect(fakeCommandInteraction("ping").data.name).toBe("ping")
  })
})
