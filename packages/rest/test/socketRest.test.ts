import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { RestError } from "@glyria/core"
import { SocketRest, type SocketRestOptions } from "@glyria/rest"
import { type OpenSocket, SocketClient } from "@glyria/socket"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const goModule = fileURLToPath(new URL("../../../go", import.meta.url))
// Contributors can work without Go, but the CI must never skip these tests.
const canRunGo = Boolean(process.env["CI"]) || spawnSync("go", ["version"]).status === 0
const isWindows = process.platform === "win32"

interface Echo {
  request: string
  authorization: string
  reason: string
  contentType: string
  body: string
}

describe.skipIf(!canRunGo)("SocketRest", () => {
  let folder: string
  let binary: string
  let server: ChildProcess
  let path: string
  let count = 0
  let opened: number
  let rest: SocketRest
  const clients: SocketRest[] = []

  const open: OpenSocket = async (options) => {
    opened++
    if (server.exitCode !== null || server.signalCode !== null) await start()
    return SocketClient.connect(path, options)
  }
  const create = (options: Partial<SocketRestOptions> = {}): SocketRest => {
    const client = new SocketRest({ open, token: "abc", ...options })
    clients.push(client)
    return client
  }
  const start = async (): Promise<void> => {
    path = isWindows
      ? `\\\\.\\pipe\\glyria-rest-${process.pid}-${count++}`
      : join(folder, `${count++}`)
    server = spawn(binary, [path], { stdio: ["ignore", "pipe", "inherit"] })
    await once(server.stdout!, "data")
  }
  const stop = async (): Promise<void> => {
    server.kill("SIGKILL")
    await once(server, "exit")
  }
  const untilWaiting = (expected: number): Promise<void> =>
    vi.waitFor(async () => {
      expect(await rest.request({ method: "GET", path: "/waiting" })).toBe(expected)
    })

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "glyria-"))
    binary = join(folder, isWindows ? "rest.exe" : "rest")
    execFileSync("go", ["build", "-o", binary, "./internal/rest/testserver"], { cwd: goModule })
  }, 120_000)
  afterAll(() => rmSync(folder, { recursive: true, force: true }))
  beforeEach(async () => {
    await start()
    opened = 0
    rest = create()
  })
  afterEach(() => {
    for (const client of clients.splice(0)) client.close()
    server.kill()
  })

  it("sends a complete request", async () => {
    const echo = await rest.request<Echo>({
      method: "POST",
      path: "/echo/1",
      query: { id: ["1", 2, undefined], after: undefined, with_counts: true, name: "a&b" },
      body: { content: "é 🎉", nonce: undefined },
      reason: "Été",
    })
    expect(echo).toEqual({
      request: "POST /echo/1?id=1&id=2&name=a%26b&with_counts=true",
      authorization: "Bot abc",
      reason: "%C3%89t%C3%A9",
      contentType: "application/json",
      body: '{"content":"é 🎉"}',
    })
  })

  it("sends files", async () => {
    const echo = await rest.request<Echo>({
      method: "POST",
      path: "/echo/1",
      body: { content: "hi" },
      files: [
        { name: "a.txt", data: new TextEncoder().encode("first"), contentType: "text/plain" },
        { name: "b.bin", data: new TextEncoder().encode("second"), field: "file" },
      ],
    })
    expect(echo.contentType).toBe("multipart/form-data")
    expect(echo.body.split("\r\n")).toEqual([
      "--boundary",
      'Content-Disposition: form-data; name="payload_json"',
      "Content-Type: application/json",
      "",
      '{"content":"hi"}',
      "--boundary",
      'Content-Disposition: form-data; name="files[0]"; filename="a.txt"',
      "Content-Type: text/plain",
      "",
      "first",
      "--boundary",
      'Content-Disposition: form-data; name="file"; filename="b.bin"',
      "Content-Type: application/octet-stream",
      "",
      "second",
      "--boundary--",
      "",
    ])
  })

  it("returns undefined without content, and bytes when it is not JSON", async () => {
    expect(await rest.request({ method: "GET", path: "/empty" })).toBeUndefined()
    const csv = await rest.request<Uint8Array>({ method: "GET", path: "/csv" })
    expect(csv).toBeInstanceOf(Uint8Array)
    expect(new TextDecoder().decode(csv)).toBe("user_id\n1")
  })

  it("explains refusals without showing tokens", async () => {
    const refused = rest.request({ method: "POST", path: "/webhooks/1/secret", body: {} })
    const error = await refused.catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(RestError)
    expect(error).toMatchObject({
      status: 400,
      code: 50035,
      fields: [{ field: "content", code: "BASE_TYPE_REQUIRED", message: "This field is required" }],
    })
    expect((error as Error).message).not.toContain("secret")
    const proxy = rest.request({ method: "GET", path: "/proxy-error" })
    await expect(proxy).rejects.toMatchObject({ name: "RestError", status: 403, code: undefined })
  })

  it("explains invalid requests and tokens", async () => {
    await expect(rest.request({ method: "GET", path: "/echo/../x" })).rejects.toThrow(
      "GET request failed: the path must not contain",
    )
    const query = { a: {} } as never
    await expect(rest.request({ method: "GET", path: "/echo/", query })).rejects.toThrow('"a"')
    const invalid = create({ token: "Bot abc" })
    await expect(invalid.request({ method: "GET", path: "/empty" })).rejects.toThrow(
      'remove "Bot "',
    )
    const limited = create({ globalLimit: 0 })
    await expect(limited.request({ method: "GET", path: "/empty" })).rejects.toThrow("globalLimit")
  })

  it("sends the body as it was at the time of the call", async () => {
    const send = async (): Promise<string[]> => {
      const body = { value: 0 }
      const answers = [1, 2, 3].map((value) => {
        body.value = value
        return rest.request<Echo>({ method: "POST", path: `/echo/${value}`, body })
      })
      return (await Promise.all(answers)).map((echo) => echo.body)
    }
    const expected = ['{"value":1}', '{"value":2}', '{"value":3}']
    expect(await send()).toEqual(expected) // while connecting
    expect(await send()).toEqual(expected) // connected
    expect(opened).toBe(1)
  })

  it("cancels a request", async () => {
    const reason = new Error("too late")
    const early = AbortSignal.abort(reason)
    await expect(rest.request({ method: "GET", path: "/wait", signal: early })).rejects.toBe(reason)
    expect(opened).toBe(0)

    const connecting = new AbortController()
    const first = rest.request({ method: "GET", path: "/wait", signal: connecting.signal })
    connecting.abort(reason)
    await expect(first).rejects.toBe(reason)

    const controller = new AbortController()
    const second = rest.request({ method: "GET", path: "/wait", signal: controller.signal })
    await untilWaiting(1)
    controller.abort(reason)
    await expect(second).rejects.toBe(reason)
    await untilWaiting(0)
  })

  it("reconnects after a loss, without sending again what may have been sent", async () => {
    const pending = rest.request({ method: "GET", path: "/wait" })
    await untilWaiting(1)
    const lost = expect(pending).rejects.toThrow("may have succeeded")
    await stop()
    await lost
    expect(await rest.request({ method: "GET", path: "/waiting" })).toBe(0)
    expect(opened).toBe(2)
  })

  it("reconnects even if the only request was cancelled while connecting", async () => {
    const controller = new AbortController()
    const cancelled = rest.request({ method: "GET", path: "/empty", signal: controller.signal })
    controller.abort()
    await expect(cancelled).rejects.toThrow("aborted")
    await vi.waitFor(() => expect(opened).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 50))
    await stop()
    expect(await rest.request({ method: "GET", path: "/waiting" })).toBe(0)
  })

  it("tries again when the connection is lost before the first request", async () => {
    let failures = 0
    const unstable = create({
      open: async (options) => {
        const client = await open(options)
        if (failures++ === 0) await stop()
        return client
      },
    })
    expect(await unstable.request({ method: "GET", path: "/waiting" })).toBe(0)
    expect(failures).toBe(2)
  })

  it("reports that it cannot connect, then recovers", async () => {
    let works = false
    const unstable = create({
      open: (options) => (works ? open(options) : Promise.reject(new Error("no binary"))),
    })
    await expect(unstable.request({ method: "GET", path: "/empty" })).rejects.toThrow("no binary")
    works = true
    await unstable.request({ method: "GET", path: "/empty" })
  })

  it("forwards warnings", async () => {
    const onWarning = vi.fn()
    const warned = create({ onWarning })
    await warned.request({ method: "GET", path: "/blocked" })
    await vi.waitFor(() => expect(onWarning).toHaveBeenCalledOnce())
    expect(onWarning.mock.calls[0]![0]).toContain("blocked this IP address")
  })

  it("closes", async () => {
    const pending = rest.request({ method: "GET", path: "/wait" })
    await untilWaiting(1)
    rest.close()
    await expect(pending).rejects.toThrow("The REST client was closed")
    await expect(rest.request({ method: "GET", path: "/empty" })).rejects.toThrow("is closed")

    const connecting = create()
    const early = connecting.request({ method: "GET", path: "/empty" })
    connecting.close()
    await expect(early).rejects.toThrow("The REST client was closed")
  })
})
