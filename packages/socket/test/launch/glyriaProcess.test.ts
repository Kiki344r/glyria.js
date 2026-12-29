import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { GlyriaProcess, SocketClient } from "@glyria/socket"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { encodeFrame, FrameKind, FrameReader } from "../../src/frame.js"
import { privateFolder, sharedKey, socketPath } from "../../src/launch/socketPath.js"
import { prove } from "../../src/proof.js"

const repository = fileURLToPath(new URL("../../../../", import.meta.url))
const botScript = fileURLToPath(new URL("bot.ts", import.meta.url))
const keyScript = fileURLToPath(new URL("key.ts", import.meta.url))
const { version } = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as { version: string }
// Contributors can work without Go, but the CI must never skip these tests.
const canRunGo = Boolean(process.env["CI"]) || spawnSync("go", ["version"]).status === 0
const isWindows = process.platform === "win32"

let folder: string
beforeAll(() => void (folder = mkdtempSync(join(tmpdir(), "glyria-"))))
afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }))

const build = (name: string, builtVersion: string): string => {
  const binary = join(folder, isWindows ? `${name}.exe` : name)
  const flags = ["-ldflags", `-X main.version=${builtVersion}`]
  execFileSync("go", ["build", ...flags, "-o", binary, "./cmd/glyria"], {
    cwd: join(repository, "go"),
  })
  return binary
}

/** IDs of the processes listening on a path. Not available on Windows. */
const processes = (path: string): number[] =>
  execFileSync("ps", ["-ax", "-ww", "-o", "pid=,args="])
    .toString()
    .split("\n")
    .filter((line) => line.includes(`--socket ${path} `))
    .map((line) => Number.parseInt(line, 10))

const expectOneProcess = (path: string) =>
  isWindows ? undefined : expect.poll(() => processes(path), { timeout: 5_000 }).toHaveLength(1)

const isReachable = async (path: string): Promise<boolean> => {
  try {
    ;(await SocketClient.connect(path)).close()
    return true
  } catch {
    return false
  }
}

describe.skipIf(!canRunGo)("GlyriaProcess", () => {
  let binary: string
  let oldBinary: string
  let directory: string
  let path: string
  let glyria: GlyriaProcess
  const children: ChildProcess[] = []
  const paths: string[] = []

  beforeAll(() => {
    binary = build("glyria", version)
    oldBinary = build("old", "0.0.1")
  }, 180_000)

  beforeEach(() => {
    vi.stubEnv("GLYRIA_BINARY", binary)
    directory = mkdtempSync(join(folder, "bot-"))
    path = socketPath(directory)
    paths.push(path)
    glyria = new GlyriaProcess({ directory })
  })

  afterEach(async () => {
    await glyria.stop()
    for (const child of children.splice(0)) child.kill("SIGKILL")
    vi.unstubAllEnvs()
  })

  afterAll(() => {
    if (!isWindows) for (const used of paths) rmSync(`${used}.lock`, { force: true })
  })

  const startBot = (...args: string[]): ChildProcess => {
    const child = spawn(process.execPath, ["--import", "tsx", botScript, directory, ...args], {
      cwd: repository,
      stdio: ["ignore", "pipe", "inherit"],
    })
    children.push(child)
    return child
  }

  const startServer = async (executable: string): Promise<ChildProcess> => {
    const args = ["--socket", path, "--key", sharedKey().file]
    const child = spawn(executable, args, { stdio: ["ignore", "pipe", "inherit"] })
    children.push(child)
    await once(child.stdout!, "data")
    return child
  }

  it("uses a short path, stable for a project", () => {
    expect(socketPath(directory)).toBe(path)
    expect(socketPath(folder)).not.toBe(path)
    expect(Buffer.byteLength(path)).toBeLessThan(104)
    if (!isWindows) expect(lstatSync(join(path, "..")).mode & 0o777).toBe(0o700)
  })

  it("starts the process once, then reuses it", async () => {
    const first = await glyria.open()
    expect(first.serverVersion).toBe(version)
    await expectOneProcess(path)
    const before = isWindows ? [] : processes(path)
    const second = await new GlyriaProcess({ directory }).open()
    if (!isWindows) expect(processes(path)).toEqual(before)
    first.close()
    second.close()
  })

  it("starts a single process for simultaneous calls", async () => {
    const other = new GlyriaProcess({ directory })
    const clients = await Promise.all(
      Array.from({ length: 10 }, (_, index) => (index % 2 ? other : glyria).open()),
    )
    await expectOneProcess(path)
    for (const client of clients) client.close()
  })

  it("starts a single process for two bots starting together", async () => {
    const bots = [startBot(), startBot()]
    await Promise.all(bots.map((bot) => once(bot.stdout!, "data")))
    await expectOneProcess(path)
  }, 20_000)

  it("outlives a bot that is killed", async () => {
    const bot = startBot()
    await once(bot.stdout!, "data")
    const before = isWindows ? [] : processes(path)
    bot.kill("SIGKILL")
    await once(bot, "exit")

    const client = await glyria.open()
    expect((await client.request("nope").catch((error: unknown) => error)) as object).toMatchObject(
      { code: "unknown_method" },
    )
    if (!isWindows) expect(processes(path)).toEqual(before)
    client.close()
  }, 20_000)

  it("lets the bot exit once its connections are closed", async () => {
    const bot = startBot("leave")
    expect(await once(bot, "exit")).toEqual([0, null])
    expect(await isReachable(path)).toBe(true)
  }, 20_000)

  it("stops the process, and does nothing when none runs", async () => {
    const onClose = vi.fn()
    await glyria.open({ onClose })
    await glyria.stop()
    expect(await isReachable(path)).toBe(false)
    await expect.poll(() => onClose.mock.calls.length).toBe(1)
    await glyria.stop()
  })

  it("keeps running when the output is closed before anything is written", async () => {
    const args = ["--socket", path, "--key", sharedKey().file]
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] })
    children.push(child)
    child.stdout.destroy()
    child.stderr.destroy()
    await expect.poll(() => isReachable(path), { timeout: 5_000 }).toBe(true)
    expect(child.exitCode).toBeNull()
    expect(child.signalCode).toBeNull()
  })

  it.skipIf(isWindows).each(["SIGINT", "SIGTERM"] as const)(
    "leaves cleanly on %s",
    async (signal) => {
      const server = await startServer(binary)
      server.kill(signal)
      expect(await once(server, "exit")).toEqual([0, null])
      expect(() => lstatSync(path)).toThrow()
    },
  )

  it.skipIf(isWindows)("starts again after a crash", async () => {
    const server = await startServer(binary)
    server.kill("SIGKILL")
    await once(server, "exit")
    const client = await glyria.open()
    await expectOneProcess(path)
    client.close()
  })

  it("replaces a process of another version", async () => {
    const old = await startServer(oldBinary)
    const left = once(old, "exit")
    const onClose = vi.fn()
    const client = await glyria.open({ onClose })
    expect(client.serverVersion).toBe(version)
    expect(await left).toEqual([0, null])
    expect(onClose).not.toHaveBeenCalled()
    client.close()
  })

  /** A server that answers every first hello, and records all the frames it receives. */
  const fakeServer = async (answer: (nonce: string) => object) => {
    const received: unknown[] = []
    const server = createServer((socket) => {
      const reader = new FrameReader()
      let greeted = false
      socket.on("error", () => undefined)
      socket.on("data", (chunk: Buffer) => {
        reader.push(chunk)
        for (let frame = reader.next(); frame; frame = reader.next()) {
          received.push(frame.json)
          if (!greeted) {
            const { nonce } = frame.json as { nonce: string }
            socket.write(Buffer.concat(encodeFrame(FrameKind.Hello, 0, answer(nonce))))
            greeted = true
          } else if (frame.kind === FrameKind.Request) {
            server.close()
            socket.end()
          }
        }
      })
    }).listen(path)
    await once(server, "listening")
    return { server, received }
  }

  it("replaces a process of another protocol", async () => {
    const { key } = sharedKey()
    const { received } = await fakeServer((nonce) => ({
      protocol: 99,
      nonce: "theirs",
      proof: prove(key, "glyria server", path, nonce),
    }))

    const client = await glyria.open()
    expect(client.serverVersion).toBe(version)
    expect(received).toContainEqual({ proof: prove(key, "glyria bot", path, "theirs") })
    expect(received.at(-1)).toEqual({ method: "process.stop" })
    client.close()
  })

  it.each([
    ["claims our protocol and version", { protocol: 1, version }],
    ["claims another protocol, to be stopped", { protocol: 99, nonce: "n", proof: "0".repeat(64) }],
  ])("sends nothing but a hello to a squatter that %s", async (_, hello) => {
    const { server, received } = await fakeServer(() => hello)
    const untrusted = { code: "untrusted", message: expect.stringContaining("nothing was sent") }
    await expect(glyria.open()).rejects.toMatchObject(untrusted)
    await expect(glyria.stop()).rejects.toMatchObject(untrusted)
    // One hello for each of the two calls.
    expect(received).toEqual([
      { protocol: 1, nonce: expect.any(String) },
      { protocol: 1, nonce: expect.any(String) },
    ])
    server.close()
  })

  it("refuses a bot without the key", async () => {
    await startServer(binary)
    const client = await SocketClient.connect(path)
    await expect(client.request("process.stop")).rejects.toMatchObject({ code: "closed" })
    expect(await isReachable(path)).toBe(true)
    ;(await glyria.open()).close()
  })

  it("refuses an executable of another version", async () => {
    vi.stubEnv("GLYRIA_BINARY", oldBinary)
    await expect(glyria.open()).rejects.toThrow(`is not version ${version}`)
  })

  it("says what is missing when there is no executable", async () => {
    vi.stubEnv("GLYRIA_BINARY", join(folder, "nothing"))
    await expect(glyria.open()).rejects.toMatchObject({
      code: "binary_missing",
      message: expect.stringContaining("GLYRIA_BINARY points to"),
    })
    vi.stubEnv("GLYRIA_BINARY", "")
    await expect(glyria.open()).rejects.toThrow(
      `Install the package @glyria/native-${process.platform}-${process.arch}`,
    )
  })

  it("reports why the executable could not start", async () => {
    // Node refuses the --socket option, and says so on its error output.
    vi.stubEnv("GLYRIA_BINARY", process.execPath)
    await expect(glyria.open()).rejects.toMatchObject({
      code: "start_failed",
      message: expect.stringContaining("--socket"),
    })
  }, 20_000)
})

describe("sharedKey", () => {
  const newFolder = () => mkdtempSync(join(folder, "key-"))

  it("is created once, then shared", () => {
    const place = newFolder()
    const first = sharedKey(place)
    expect(first.key).toHaveLength(32)
    expect(sharedKey(place)).toEqual(first)
    expect(sharedKey(newFolder()).key).not.toEqual(first.key)
    expect(readdirSync(place)).toEqual(["key"])
    if (!isWindows) expect(lstatSync(first.file).mode & 0o777).toBe(0o600)
  })

  it("is the same for bots that start together", async () => {
    const place = newFolder()
    const bots = Array.from({ length: 4 }, () =>
      spawn(process.execPath, ["--import", "tsx", keyScript, place], { cwd: repository }),
    )
    const keys = await Promise.all(
      bots.map(async (bot) => String((await once(bot.stdout, "data"))[0])),
    )
    expect(new Set(keys).size).toBe(1)
    expect(keys[0]).toBe(sharedKey(place).key.toString("hex"))
  }, 20_000)

  it("refuses a damaged file", () => {
    const place = newFolder()
    writeFileSync(join(place, "key"), "short", { mode: 0o600 })
    expect(() => sharedKey(place)).toThrow("Delete it")
  })

  it.skipIf(isWindows)("refuses a key that others can read", () => {
    const place = newFolder()
    chmodSync(sharedKey(place).file, 0o644)
    expect(() => sharedKey(place)).toThrow("Delete it")
  })
})

describe.skipIf(isWindows)("privateFolder", () => {
  it("closes a folder that was open to others", () => {
    const path = join(folder, "open")
    mkdirSync(path)
    chmodSync(path, 0o755)
    expect(lstatSync(privateFolder(path)).mode & 0o777).toBe(0o700)
  })

  it("refuses a link, which another user could have prepared", () => {
    const path = join(folder, "link")
    symlinkSync(folder, path)
    expect(() => privateFolder(path)).toThrow("must be a folder owned by you")
  })
})
