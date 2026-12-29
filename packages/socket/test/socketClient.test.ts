import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { SocketClient, type SocketError } from "@glyria/socket"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { encodeFrame, FrameKind } from "../src/frame.js"

const goModule = fileURLToPath(new URL("../../../go", import.meta.url))
// Contributors can work without Go, but the CI must never skip these tests.
const canRunGo = Boolean(process.env["CI"]) || spawnSync("go", ["version"]).status === 0
const isWindows = process.platform === "win32"

let folder: string
let count = 0
const newPath = () =>
  isWindows ? `\\\\.\\pipe\\glyria-test-${process.pid}-${count++}` : join(folder, `${count++}`)

beforeAll(() => void (folder = mkdtempSync(join(tmpdir(), "glyria-"))))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

describe.skipIf(!canRunGo)("SocketClient with the Go server", () => {
  let binary: string
  let server: ChildProcess
  let path: string
  let client: SocketClient
  let events: [string, unknown][]
  let closed: SocketError[]

  beforeAll(() => {
    binary = join(folder, isWindows ? "echo.exe" : "echo")
    execFileSync("go", ["build", "-o", binary, "./internal/socket/echo"], { cwd: goModule })
  }, 120_000)

  beforeEach(async () => {
    path = newPath()
    server = spawn(binary, [path], { stdio: ["ignore", "pipe", "inherit"] })
    await once(server.stdout!, "data")
    events = []
    closed = []
    client = await SocketClient.connect(path, {
      onEvent: (name, data) => void events.push([name, data]),
      onClose: (error) => void closed.push(error),
    })
  })
  afterEach(() => {
    client.close()
    server.kill()
  })

  it("carries JSON and files", async () => {
    expect(client.serverVersion).toBe("test")
    const large = new Uint8Array(3_000_000).map((_, index) => index % 251)
    const params = { text: "é 🎉 </script>", id: "18446744073709551615" }
    const answer = await client.request("echo", params, { binary: [new Uint8Array([9]), large] })
    expect(answer.result).toEqual(params)
    expect(Buffer.compare(answer.binary, Buffer.concat([new Uint8Array([9]), large]))).toBe(0)
    expect((await client.request("echo")).result).toBeUndefined()
  })

  it("matches the answers of simultaneous requests", async () => {
    const ids = Array.from({ length: 500 }, (_, index) => index)
    const answers = await Promise.all(ids.map((id) => client.request("echo", id)))
    expect(answers.map(({ result }) => result)).toEqual(ids)
  })

  it("receives events in order", async () => {
    await client.request("events", 5_000)
    expect(events).toEqual(Array.from({ length: 5_000 }, (_, index) => ["COUNT", index]))
  })

  it("reports errors with their details", async () => {
    await expect(client.request("fail")).rejects.toMatchObject({
      name: "SocketError",
      code: "refused",
      message: "No.",
      data: { status: 403 },
    })
    await expect(client.request("nope")).rejects.toMatchObject({ code: "unknown_method" })
  })

  it("cancels a request on both sides", async () => {
    const controller = new AbortController()
    const request = client.request("wait", undefined, { signal: controller.signal })
    controller.abort(new Error("changed my mind"))
    await expect(request).rejects.toThrow("changed my mind")
    await expect
      .poll(async () => (await client.request("cancelled")).result, { timeout: 2_000 })
      .toBe(1)
    await expect(client.request("echo", 1, { signal: controller.signal })).rejects.toThrow()
  })

  it("lets a restarted bot connect again", async () => {
    const waiting = client.request("wait")
    client.close()
    await expect(waiting).rejects.toMatchObject({ code: "closed" })
    await expect(client.request("echo")).rejects.toMatchObject({ code: "closed" })
    client = await SocketClient.connect(path)
    expect((await client.request("echo", 1)).result).toBe(1)
    expect(closed).toEqual([])
  })

  it("rejects requests and warns once when the server dies", async () => {
    const waiting = client.request("wait")
    client.request("exit").catch(() => undefined)
    await expect(waiting).rejects.toMatchObject({ code: "closed" })
    expect(closed).toHaveLength(1)
  })
})

describe("SocketClient connection errors", () => {
  it("says when nothing listens", async () => {
    const path = newPath()
    await expect(SocketClient.connect(path)).rejects.toMatchObject({ code: "unreachable" })
  })

  it("says what to do when the protocols differ", async () => {
    const path = newPath()
    const server = createServer((socket) => {
      socket.on("error", () => undefined)
      socket.write(Buffer.concat(encodeFrame(FrameKind.Hello, 0, { protocol: 99 })))
    }).listen(path)
    await once(server, "listening")
    await expect(SocketClient.connect(path)).rejects.toThrow("Stop the running Glyria process")
    server.close()
  })
})
