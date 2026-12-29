import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { GatewayCommand, GatewayEvent, GatewayHandlers } from "@glyria/core"
import { GatewayFatalError } from "@glyria/core"
import { SocketGateway } from "@glyria/gateway"
import { type OpenSocket, SocketClient, SocketError } from "@glyria/socket"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"

const goModule = fileURLToPath(new URL("../../../go", import.meta.url))
// Contributors can work without Go, but the CI must never skip these tests.
const canRunGo = Boolean(process.env["CI"]) || spawnSync("go", ["version"]).status === 0
const isWindows = process.platform === "win32"

const options = { token: "token", intents: 513 }
const session = { user: { id: "42" }, applicationId: "43", shardCount: 1 }
const presence = (state: string) =>
  ({ op: 3, d: { since: null, activities: [], status: state, afk: false } }) as GatewayCommand
const payload = (sequence: number, name: string) => ({ op: 0, s: sequence, t: name, d: {} })

class Bot implements GatewayHandlers {
  readonly events: GatewayEvent[] = []
  readonly errors: GatewayFatalError[] = []
  readonly dropped: number[] = []
  readonly warnings: string[] = []
  readonly gateway: SocketGateway

  constructor(open: OpenSocket) {
    this.gateway = new SocketGateway({ open, onDropped: (count) => void this.dropped.push(count) })
  }

  get names(): string[] {
    return this.events.map(({ name }) => name)
  }

  event(event: GatewayEvent): void {
    this.events.push(event)
  }

  fatal(error: GatewayFatalError): void {
    this.errors.push(error)
  }

  warning(message: string): void {
    this.warnings.push(message)
  }
}

describe.skipIf(!canRunGo)("SocketGateway with the Go module", () => {
  let folder: string
  let binary: string
  let path: string
  let count = 0
  let server: ChildProcess | undefined
  let control: SocketClient
  let bots: Bot[]

  const start = async (onIdentify = "accept"): Promise<void> => {
    server = spawn(binary, [path, onIdentify], { stdio: ["ignore", "pipe", "inherit"] })
    await once(server.stdout!, "data")
    control = await SocketClient.connect(path)
  }
  const stop = async (): Promise<void> => {
    if (!server) return
    const exited = once(server, "exit")
    server.kill()
    server = undefined
    await exited
  }
  const newBot = (): Bot => {
    const bot = new Bot((socketOptions) => SocketClient.connect(path, socketOptions))
    bots.push(bot)
    return bot
  }
  const discordSends = (...payloads: unknown[]) => control.request("discord.send", payloads)
  const discordLog = async () => (await control.request("discord.log")).result

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "glyria-"))
    binary = join(folder, isWindows ? "testserver.exe" : "testserver")
    execFileSync("go", ["build", "-o", binary, "./internal/gateway/testserver"], { cwd: goModule })
  }, 120_000)
  afterAll(() => rmSync(folder, { recursive: true, force: true }))

  beforeEach(() => {
    path = isWindows
      ? `\\\\.\\pipe\\glyria-gateway-${process.pid}-${count++}`
      : join(folder, `${count++}`)
    bots = []
  })
  afterEach(async () => {
    await Promise.all(bots.map(({ gateway }) => gateway.detach()))
    control.close()
    await stop()
  })

  it("connects, receives events and sends commands", async () => {
    await start()
    const bot = newBot()
    await expect(bot.gateway.send(0, presence("idle"))).rejects.toThrow("Call connect() first")
    expect(await bot.gateway.connect(options, bot)).toEqual(session)
    await expect(bot.gateway.connect(options, bot)).rejects.toThrow("already connected")
    await discordSends({ op: 0, s: 2, t: "NOT_DOCUMENTED", d: { id: "18446744073709551615" } })
    await expect.poll(() => bot.names).toEqual(["READY", "NOT_DOCUMENTED"])
    expect(bot.events[1]).toEqual({
      shardId: 0,
      name: "NOT_DOCUMENTED",
      data: { id: "18446744073709551615" },
    })
    await bot.gateway.send(0, presence("idle"))
    await expect.poll(discordLog).toMatchObject([{ op: 2 }, presence("idle")])
    await expect(bot.gateway.send(1, presence("idle"))).rejects.toMatchObject({
      code: "gateway_invalid",
    })
    expect(bot.dropped).toEqual([])
  })

  it("keeps the session while the bot restarts", async () => {
    await start()
    const first = newBot()
    await first.gateway.connect(options, first)
    await expect.poll(() => first.names).toEqual(["READY"])
    await first.gateway.detach()
    await expect(first.gateway.send(0, presence("idle"))).rejects.toThrow("Call connect() first")
    await discordSends(...Array.from({ length: 1_003 }, (_, index) => payload(index + 2, "MISSED")))

    const second = newBot()
    expect(await second.gateway.connect(options, second)).toEqual(session)
    await expect.poll(() => second.events.length).toBe(1_000)
    expect(second.dropped).toEqual([3])
    expect(first.names).toEqual(["READY"])
    expect(await discordLog()).toMatchObject([{ op: 2 }])
  })

  it("ends the session, even after a detach", async () => {
    await start()
    const bot = newBot()
    await bot.gateway.connect(options, bot)
    await bot.gateway.detach()
    await bot.gateway.disconnect()
    await expect.poll(discordLog).toMatchObject([{ op: 2 }, { closeCode: 1000 }])
    await bot.gateway.disconnect()
  })

  it("explains why Discord refuses the bot", async () => {
    await start("4014")
    const bot = newBot()
    const error = await bot.gateway.connect(options, bot).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(GatewayFatalError)
    expect(error).toMatchObject({ closeCode: 4014, shardId: 0 })
    expect(bot.errors).toEqual([])
    await expect(bot.gateway.send(0, presence("idle"))).rejects.toThrow("Call connect() first")
  })

  it("tells when Discord stops a connected bot", async () => {
    await start()
    const bot = newBot()
    await bot.gateway.connect(options, bot)
    await control.request("discord.close", 4004)
    await expect.poll(() => bot.errors).toMatchObject([{ closeCode: 4004, shardId: 0 }])
    expect(bot.errors[0]).toBeInstanceOf(GatewayFatalError)
    await expect(bot.gateway.send(0, presence("idle"))).rejects.toThrow("Call connect() first")
  })

  it("comes back with its last presence when the process is lost", async () => {
    await start()
    const bot = newBot()
    await bot.gateway.connect(options, bot)
    await bot.gateway.send(0, presence("dnd"))
    await stop()
    const voice: GatewayCommand = {
      op: 4,
      d: { guild_id: "1", channel_id: null, self_mute: false, self_deaf: false },
    }
    const sent = bot.gateway.send(0, voice)
    await start()
    await sent
    await expect
      .poll(discordLog)
      .toMatchObject([{ op: 2, d: { ...options, presence: presence("dnd").d } }, voice])
    await expect.poll(() => bot.names).toEqual(["READY", "READY"])
  })

  it("tells when Discord refuses the bot that comes back", async () => {
    await start()
    const bot = newBot()
    await bot.gateway.connect(options, bot)
    await stop()
    await start("4014")
    await expect.poll(() => bot.errors, { timeout: 5_000 }).toMatchObject([{ closeCode: 4014 }])
  })

  it("warns once per loss while it cannot come back", async () => {
    await start()
    let attempts = 0
    let missing = false
    const bot = new Bot(async (socketOptions) => {
      attempts++
      if (missing) throw new SocketError("binary_missing", "The executable is missing.")
      return SocketClient.connect(path, socketOptions)
    })
    bots.push(bot)
    await bot.gateway.connect(options, bot)
    for (const losses of [1, 2]) {
      missing = true
      attempts = 0
      await stop()
      await expect.poll(() => attempts, { timeout: 5_000 }).toBeGreaterThanOrEqual(2)
      expect(bot.warnings).toHaveLength(losses)
      expect(bot.warnings.at(-1)).toContain("The executable is missing.")
      await start()
      missing = false
      await bot.gateway.send(0, presence("idle"))
    }
    expect(bot.errors).toEqual([])
  })

  it("tells why the connection waits", async () => {
    await start("quota")
    const bot = newBot()
    const failure = expect(bot.gateway.connect(options, bot)).rejects.toThrow("before it was ready")
    await expect.poll(() => bot.warnings).toHaveLength(1)
    expect(bot.warnings[0]).toContain("must wait 1h0m1s")
    await bot.gateway.detach()
    await failure
  })

  it("can be cancelled while it connects", async () => {
    await start("ignore")
    const bot = newBot()
    const connecting = bot.gateway.connect(options, bot)
    const failure = expect(connecting).rejects.toThrow("before it was ready")
    await expect.poll(discordLog).toMatchObject([{ op: 2 }])
    await bot.gateway.disconnect()
    await failure
    await expect.poll(discordLog).toMatchObject([{ op: 2 }, { closeCode: 1000 }])
  })
})
