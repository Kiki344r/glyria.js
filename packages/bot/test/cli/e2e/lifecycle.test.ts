import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GlyriaProcess } from "@glyria/socket"
import { fakeButtonInteraction, fakeCommandInteraction, fakeGuildMessage } from "@glyria/testing"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { version } from "../../../src/cli/version.js"
import { FakeDiscord } from "./fakeDiscord.js"
import { repository, type RunningCommand, TestProject } from "./project.js"

// Contributors can work without Go, but the CI must never skip these tests.
const canRunGo = Boolean(process.env["CI"]) || spawnSync("go", ["version"]).status === 0
const isWindows = process.platform === "win32"

const config = `import { defineGlyriaConfig } from "@glyria/bot"
export default defineGlyriaConfig({ intents: ["Guilds", "GuildMessages"] })
`
/** Leaves some time without any bot: the old one is gone once this file loads. */
const event = `import { GlyriaEvent } from "@glyria/bot"
console.log("loading", process.pid)
await new Promise((resolve) => setTimeout(resolve, 200))
export default new GlyriaEvent()
  .setName("messageCreate")
  .execute(({ message }) => console.log("received", message.id))
`
const command = (reply: string) => `import { GlyriaCommand } from "@glyria/bot"
export default new GlyriaCommand()
  .setName("ping")
  .setDescription("Pong")
  .execute(async (ctx) => {
    await ctx.reply("${reply}")
  })
`

/** The bot restarts in a loop with the real process of Glyria, in front of a fake Discord. */
describe.skipIf(!canRunGo)("glyria dev, build and start", { timeout: 60_000 }, () => {
  let folder: string
  let binary: string
  let discord: FakeDiscord
  let project: TestProject
  let interactions = 0

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "glyria-"))
    binary = join(folder, isWindows ? "glyria.exe" : "glyria")
    const flags = ["-ldflags", `-X main.version=${version}`]
    execFileSync("go", ["build", ...flags, "-o", binary, "./cmd/glyria"], {
      cwd: join(repository, "go"),
    })
    // These tests must never reach the real Discord.
    if (!readFileSync(binary).includes("GLYRIA_API_URL")) {
      throw new Error("The executable ignores GLYRIA_API_URL.")
    }
  }, 180_000)
  afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }))

  beforeEach(async () => {
    discord = new FakeDiscord()
    await discord.start()
    project = new TestProject({
      GLYRIA_BINARY: binary,
      GLYRIA_API_URL: `http://${discord.address}`,
      TOKEN: "",
    })
    // Read from .env by the bot: a variable that is set, even empty, wins over the file.
    delete project.environment["TOKEN"]
    expect((await project.finish("init")).code).toBe(0)
    project.useSources()
    project.write(".env", "TOKEN=token")
  })
  /** Replaces the example of the template. */
  const writeBot = (): void => {
    rmSync(join(project.root, "src"), { recursive: true })
    project.write("glyria.config.ts", config)
    project.write("src/events/message.ts", event)
    project.write("src/commands/ping.ts", command("Pong 1"))
  }
  afterEach(async () => {
    await new GlyriaProcess({ directory: project.root }).stop()
    project.remove()
    discord.stop()
  })

  const interact = (
    create: typeof fakeCommandInteraction | typeof fakeButtonInteraction,
    target: string,
  ): void => {
    const number = ++interactions
    const changes = { id: `60000000000000000${number}`, token: `interaction${number}` }
    discord.dispatch("INTERACTION_CREATE", create(target, changes))
  }
  const useCommand = (): void => interact(fakeCommandInteraction, "ping")
  /** The bot answered the last command with a text. */
  const answers = (text: string) =>
    vi.waitFor(() => {
      const calls = discord.calls.filter(({ request }) =>
        request.includes(`/interaction${interactions}`),
      )
      expect(JSON.stringify(calls)).toContain(text)
    }, 10_000)
  const sendMessage = (id: string): void =>
    discord.dispatch("MESSAGE_CREATE", fakeGuildMessage({ id }))
  const expectOneSession = (): void => {
    expect(discord.identifies).toHaveLength(1)
    expect(discord).toMatchObject({ connections: 1, resumes: 0 })
  }
  const isRunning = (pid: number): boolean => {
    try {
      return process.kill(pid, 0)
    } catch {
      return false
    }
  }

  it("creates a project that works", async () => {
    expect(project.typeCheck()).toBe("")
    expect((await project.finish("deploy")).output).toContain("+ /ping new")
    const dev = project.run("dev")
    await dev.prints("is online")
    useCommand()
    await answers("ping-again")
    interact(fakeButtonInteraction, "ping-again")
    await answers("Pong again")
    expect(await dev.exits("SIGINT")).toBe(0)
    expect(dev.output).toContain("The bot is offline.")
  })

  it("restarts the bot without cutting the connection to Discord", async () => {
    writeBot()
    const dev = project.run("dev")
    await dev.prints("is online")
    expect(discord.identifies).toMatchObject([{ token: "token", intents: 513 }])
    useCommand()
    await answers("Pong 1")

    for (let restart = 2; restart <= 4; restart++) {
      project.write("src/commands/ping.ts", command(`Pong ${restart}`))
      await dev.prints("src/commands/ping.ts changed, restarting")
      await dev.prints("loading")
      sendMessage(`70000000000000000${restart}`)
      useCommand()
      await dev.prints("is online", `received 70000000000000000${restart}`)
      await answers(`Pong ${restart}`)
    }

    project.write("src/commands/ping.ts", "export default {\n  a: ( ,\n}")
    await dev.prints("Syntax error at src/commands/ping.ts:2:7")
    await dev.prints("Waiting for a change")
    project.write("src/commands/ping.ts", command("Fixed"))
    await dev.prints("is online")
    project.write(".env", "TOKEN=token\nOTHER=1")
    await dev.prints(".env changed")
    await dev.prints("is online")
    useCommand()
    await answers("Fixed")
    expectOneSession()
    expect(discord.closeCodes).toEqual([])

    expect(await dev.exits("SIGINT")).toBe(0)
    await vi.waitFor(() => expect(discord.closeCodes).toEqual([1000]))
    expectOneSession()
  })

  it.skipIf(isWindows)("leaves no bot behind when the terminal is killed", async () => {
    writeBot()
    const dev = project.run("dev")
    await dev.prints("loading ")
    const pid = Number.parseInt(dev.output, 10)
    await dev.prints("is online")
    expect(isRunning(pid)).toBe(true)
    await dev.exits("SIGKILL")
    await vi.waitFor(() => expect(isRunning(pid)).toBe(false), 10_000)

    // The connection stays open for a while: the next start finds it.
    const next = project.run("dev")
    await next.prints("is online")
    expectOneSession()
    expect(await next.exits("SIGTERM")).toBe(0)
  })

  it("registers the commands once", async () => {
    writeBot()
    const dryRun = await project.finish("deploy", "--dry-run")
    expect(dryRun).toMatchObject({ code: 0, output: expect.stringContaining("+ /ping new") })
    const first = await project.finish("deploy")
    expect(first).toMatchObject({ code: 0, output: expect.stringContaining("Deployed 1 command.") })
    const second = await project.finish("deploy")
    expect(second).toMatchObject({ code: 0, output: expect.stringContaining("Nothing to deploy") })
    expect(discord.callsTo("PUT")).toHaveLength(1)
    expect(discord.connections).toBe(0)
  })

  it.skipIf(isWindows)("builds the bot, then restarts it in production", async () => {
    writeBot()
    expect(await project.finish("start")).toEqual({
      code: 1,
      output: "✗ There is no build in dist/. Run `glyria build` first.\n",
    })
    project.write("src/commands/old.ts", command("Old").replace('"ping"', '"old"'))
    expect(await project.finish("build")).toEqual({
      code: 0,
      output: expect.stringContaining("Built in dist/"),
    })
    rmSync(join(project.root, "src/commands/old.ts"))
    project.write("src/commands/ping.ts", `${command("Pong")}const wrong: number = "text"\n`)
    const failed = await project.finish("build")
    expect(failed.code).toBe(1)
    expect(failed.output).toContain("src/commands/ping.ts(8,7): error TS2322")
    // The previous build is still there.
    expect(project.read("dist/src/commands/old.js")).toContain("Old")

    project.write("src/commands/ping.ts", command("Built"))
    expect(await project.finish("build")).toEqual({
      code: 0,
      output: expect.stringContaining("Built in dist/"),
    })
    expect(() => project.read("dist/src/commands/old.js")).toThrow("ENOENT")

    let bot: RunningCommand = project.run("start")
    await bot.prints("is online")
    expect(await bot.exits("SIGTERM")).toBe(0)
    useCommand()
    bot = project.run("start")
    await bot.prints("is online")
    await answers("Built")
    expectOneSession()
    expect(discord.closeCodes).toEqual([])
    expect(await bot.exits("SIGINT")).toBe(0)
    await vi.waitFor(() => expect(discord.closeCodes).toEqual([1000]))
  })

  it("ends with code 1 when the bot crashes, and keeps the connection for the next start", async () => {
    writeBot()
    project.write("dist/glyria.config.js", config)
    const crash = 'setTimeout(() => { throw new Error("Crash") })'
    project.write(
      "dist/src/events/message.js",
      event.replace('console.log("received", message.id)', crash),
    )
    const bot = project.run("start")
    await bot.prints("is online")
    sendMessage("700000000000000001")
    expect(await bot.exits()).toBe(1)
    expect(bot.output).toContain("Error: Crash")
    expect(discord.closeCodes).toEqual([])
  })

  it("ends with code 1 when Discord refuses the token", async () => {
    writeBot()
    project.write("dist/glyria.config.js", config)
    discord.refusesToken = true
    expect(await project.finish("start")).toEqual({
      code: 1,
      output: expect.stringContaining("Discord rejected the bot token."),
    })
    project.write("dist/glyria.config.js", 'export default { intents: ["guilds"] }')
    expect(await project.finish("start")).toEqual({
      code: 1,
      output: '✗ Unknown intent "guilds". Did you mean "Guilds"?\n',
    })
    project.write(".env", "TOKEN=")
    expect(await project.finish("start")).toEqual({
      code: 1,
      output: expect.stringContaining("No bot token found."),
    })
  })
})
