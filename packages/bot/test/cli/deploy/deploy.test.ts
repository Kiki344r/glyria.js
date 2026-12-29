import { RestError } from "@glyria/core"
import { FakeRest } from "@glyria/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { deployCommands } from "../../../src/cli/deploy/deploy.js"
import { captureOutput } from "../captureOutput.js"
import { asSentByDiscord } from "../e2e/fakeDiscord.js"

const ping = { name: "ping", description: "Pong" }

describe("deployCommands", () => {
  let rest: FakeRest
  let printed: () => string
  const confirm = vi.fn(async () => true)

  /** Discord with some commands, in one scope. */
  const discordHas = (commands: object[], path = "/applications/:id/commands"): void => {
    rest.on("GET", path, () => commands.map(asSentByDiscord)).on("PUT", path, ({ body }) => body)
  }
  const deploy = (commands: object[], options: { guildId?: string; dryRun?: boolean } = {}) =>
    deployCommands(commands, { rest, confirm, guildId: undefined, dryRun: false, ...options })
  const sent = () => rest.requests.filter(({ method }) => method !== "GET")

  beforeEach(() => {
    printed = captureOutput()
    confirm.mockReset().mockResolvedValue(true)
    rest = new FakeRest().on("GET", "/applications/@me", () => ({ id: "1", name: "Tester" }))
  })
  afterEach(() => vi.restoreAllMocks())

  it("replaces every command at once", async () => {
    discordHas([])
    await deploy([ping])
    expect(sent()).toMatchObject([
      { method: "PUT", path: "/applications/1/commands", body: [ping] },
    ])
    expect(rest.requests[1]!.query).toEqual({ with_localizations: true })
    expect(printed()).toContain("+ /ping new")
    expect(confirm).not.toHaveBeenCalled()
  })

  it("sends nothing when nothing changed", async () => {
    discordHas([ping])
    await deploy([ping])
    expect(sent()).toEqual([])
    expect(printed()).toContain("Nothing to deploy: 1 command up to date.")
  })

  it("sends nothing for a dry run", async () => {
    discordHas([{ ...ping, name: "old" }])
    await deploy([ping], { dryRun: true })
    expect(sent()).toEqual([])
    expect(printed()).toContain("- /old")
    expect(confirm).not.toHaveBeenCalled()
  })

  it("asks before it removes commands", async () => {
    discordHas([{ ...ping, name: "old" }])
    confirm.mockResolvedValue(false)
    await deploy([ping])
    expect(confirm).toHaveBeenCalledWith("Remove 1 command from Discord?")
    expect(printed()).toContain("1 command will be removed from Discord")
    expect(sent()).toEqual([])
  })

  it("deploys in one server", async () => {
    discordHas([], "/applications/:id/guilds/:guild/commands")
    await deploy([ping], { guildId: "2" })
    expect(sent()).toMatchObject([{ path: "/applications/1/guilds/2/commands" }])
  })

  it("names the command that Discord refuses", async () => {
    discordHas([])
    rest.on("PUT", "/applications/:id/commands", ({ method, path }) => {
      const field = { _errors: [{ code: "X", message: "Too long" }] }
      const errors = { 1: { options: { 0: { name: field } } } }
      throw new RestError({ method, path, status: 400, body: { code: 50035, errors } })
    })
    await expect(deploy([ping, { ...ping, name: "ban" }])).rejects.toThrow(
      "Discord refused the commands:\n/ban, options.0.name: Too long",
    )
  })

  it.each([
    [401, 0, "Discord rejected the bot token"],
    [403, 50001, "no access to this server"],
  ])("explains a %i", async (status, code, message) => {
    rest.on("GET", "/applications/:id/guilds/:guild/commands", ({ method, path }) => {
      throw new RestError({ method, path, status, body: { code } })
    })
    await expect(deploy([ping], { guildId: "2" })).rejects.toThrow(message)
  })

  it("checks how many commands an app can have", async () => {
    const commands = Array.from({ length: 101 }, (_, index) => ({ ...ping, name: `c${index}` }))
    await expect(deploy(commands)).rejects.toThrow("accepts 100 slash commands at most")
    expect(rest.requests).toEqual([])
  })
})
