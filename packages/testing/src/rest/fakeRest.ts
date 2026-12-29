import { setImmediate as nextTurn } from "node:timers/promises"
import type { Rest, RestMethod, RestRequest } from "@glyria/core"
import { copyThroughJson } from "../copy.js"

/** Parts of the path matched by `:name`. */
export type FakeRestParams = Readonly<Record<string, string>>

/** Answers a request. Throw a `RestError` to simulate a refusal. */
export type FakeRestHandler = (request: RestRequest, params: FakeRestParams) => unknown

interface Route {
  method: RestMethod
  segments: readonly string[]
  handler: FakeRestHandler
}

const matchPath = (segments: readonly string[], path: string): FakeRestParams | undefined => {
  const parts = path.split("/")
  if (parts.length !== segments.length) return undefined
  const params: Record<string, string> = {}
  for (const [index, segment] of segments.entries()) {
    const part = parts[index] ?? ""
    if (segment.startsWith(":")) params[segment.slice(1)] = part
    else if (segment !== part) return undefined
  }
  return params
}

/**
 * A Discord API without Discord. Requests fail until {@link FakeRest.on} says what to answer.
 * @example
 * const rest = new FakeRest().on("GET", "/users/:id", (_request, { id }) => ({ id }))
 * await rest.request({ method: "GET", path: "/users/1" }) // { id: "1" }
 */
export class FakeRest implements Rest {
  /** Requests sent by the bot, oldest first. */
  readonly requests: RestRequest[] = []
  readonly #routes: Route[] = []

  /**
   * Answers the requests of a route. The last matching route wins.
   * @param path - Path where `:name` matches any value, such as `/channels/:id/messages`
   */
  on(method: RestMethod, path: string, handler: FakeRestHandler): this {
    this.#routes.unshift({ method, segments: path.split("/"), handler })
    return this
  }

  async request<Result = unknown>(request: RestRequest): Promise<Result> {
    request.signal?.throwIfAborted()
    const received = { ...request }
    if (request.body !== undefined) received.body = copyThroughJson(request.body)
    this.requests.push(received)
    await nextTurn()
    request.signal?.throwIfAborted()

    for (const { method, segments, handler } of this.#routes) {
      const params = method === request.method ? matchPath(segments, request.path) : undefined
      if (!params) continue
      const result = await handler(received, params)
      return (result instanceof Uint8Array ? result : copyThroughJson(result)) as Result
    }
    const { method, path } = request
    throw new Error(
      `No answer for ${method} ${path}. Add one with rest.on("${method}", "${path}", …).`,
    )
  }
}
