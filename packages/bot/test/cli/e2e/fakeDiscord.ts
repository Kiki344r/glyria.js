import { once } from "node:events"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { constants, createDeflate, type Deflate } from "node:zlib"
import { ServerSocket } from "./webSocket.js"

export const applicationId = "200000000000000001"
export const guildId = "300000000000000001"

const user = { id: applicationId, username: "Tester", discriminator: "0", avatar: null, bot: true }

/** A call to the API, without the ones made by the gateway. */
export interface ApiCall {
  request: string
  body: unknown
}

/** Discord, reduced to what the CLI uses: one gateway, and the API of the commands. */
export class FakeDiscord {
  /** Payloads sent to open or resume a session, in order. */
  readonly identifies: { token: string; intents: number }[] = []
  resumes = 0
  /** WebSockets opened since the start. */
  connections = 0
  readonly closeCodes: number[] = []
  readonly calls: ApiCall[] = []
  /** Answers 401 to every request. */
  refusesToken = false
  readonly #server: Server
  #socket: ServerSocket | undefined
  #compression: Deflate | undefined
  #sequence = 0
  #sending = Promise.resolve()
  #commands: object[] = []

  constructor() {
    this.#server = createServer((request, response) => void this.#answer(request, response))
    this.#server.on("upgrade", (request, stream) => this.#accept(new ServerSocket(request, stream)))
  }

  async start(): Promise<void> {
    this.#server.listen(0, "127.0.0.1")
    await once(this.#server, "listening")
  }

  stop(): void {
    this.#socket?.destroy()
    this.#server.closeAllConnections()
    this.#server.close()
  }

  get address(): string {
    return `127.0.0.1:${(this.#server.address() as AddressInfo).port}`
  }

  /** Calls whose method and path start with a text. */
  callsTo(start: string): ApiCall[] {
    return this.calls.filter(({ request }) => request.startsWith(start))
  }

  /** Sends an event to the bot. */
  dispatch(name: string, data: unknown): void {
    this.#send({ op: 0, s: ++this.#sequence, t: name, d: data })
  }

  #accept(socket: ServerSocket): void {
    this.connections++
    this.#socket = socket
    // Discord compresses a whole connection as one stream, flushed after each payload.
    this.#compression = createDeflate()
    socket.onClose = (code) => void this.closeCodes.push(code)
    socket.onMessage = (text) => {
      const { op, d } = JSON.parse(text) as { op: number; d: unknown }
      if (op === 1) this.#send({ op: 11 })
      if (op === 6) this.resumes++
      if (op !== 2) return
      this.identifies.push(d as { token: string; intents: number })
      this.dispatch("READY", {
        v: 10,
        user,
        guilds: [],
        session_id: "session",
        resume_gateway_url: `ws://${this.address}`,
        application: { id: applicationId, flags: 0 },
      })
    }
    this.#send({ op: 10, d: { heartbeat_interval: 45_000 } })
  }

  #send(payload: object): void {
    const socket = this.#socket!
    const compression = this.#compression!
    this.#sending = this.#sending.then(async () => {
      compression.write(JSON.stringify(payload))
      await new Promise<void>((resolve) => compression.flush(constants.Z_SYNC_FLUSH, resolve))
      const parts: Buffer[] = []
      for (let part; (part = compression.read() as Buffer | null); ) parts.push(part)
      socket.send(Buffer.concat(parts))
    })
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const text = Buffer.concat(chunks).toString()
    const { pathname } = new URL(request.url!, "http://localhost")
    const route = `${request.method} ${pathname}`
    const body: unknown = text ? JSON.parse(text) : undefined
    this.calls.push({ request: route, body })
    if (this.refusesToken) {
      response.writeHead(401, { "Content-Type": "application/json" })
      return void response.end('{"message":"401: Unauthorized","code":0}')
    }
    const result = this.#handle(route, body)
    response.writeHead(result === undefined ? 204 : 200, { "Content-Type": "application/json" })
    response.end(result === undefined ? undefined : JSON.stringify(result))
  }

  #handle(route: string, body: unknown): unknown {
    if (route === "GET /gateway/bot") {
      return {
        url: `ws://${this.address}`,
        shards: 1,
        session_start_limit: { total: 1000, remaining: 999, reset_after: 0, max_concurrency: 1 },
      }
    }
    if (route === "GET /applications/@me") {
      return { id: applicationId, name: "Tester", integration_types_config: { 0: {} } }
    }
    if (route === `GET /applications/${applicationId}/commands`) return this.#commands
    if (route === `PUT /applications/${applicationId}/commands`) {
      return (this.#commands = (body as object[]).map(asSentByDiscord))
    }
    return undefined
  }
}

/** Adds the fields and defaults that Discord returns. */
export const asSentByDiscord = (command: object, index: number): object => ({
  id: `40000000000000000${index}`,
  application_id: applicationId,
  version: "500000000000000001",
  default_member_permissions: null,
  type: 1,
  name_localizations: null,
  description_localizations: null,
  dm_permission: true,
  contexts: null,
  integration_types: [0],
  nsfw: false,
  ...command,
})
