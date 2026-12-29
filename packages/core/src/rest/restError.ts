import type { RestMethod } from "./rest.js"

/** A field refused by Discord. */
export interface RestFieldError {
  /** Path of the field, such as `embeds.0.title`. Empty when the whole body is refused. */
  readonly field: string
  /** Code of the error, such as `BASE_TYPE_REQUIRED`. */
  readonly code: string
  /** Explanation written by Discord. */
  readonly message: string
}

/** Options of {@link RestError}. */
export interface RestErrorOptions {
  method: RestMethod
  path: string
  /** HTTP status. */
  status: number
  /** Body of the response, if any. */
  body?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/** Flattens the nested `errors` object of Discord. */
const readFieldErrors = (node: unknown, path: readonly string[] = []): RestFieldError[] => {
  if (!isRecord(node)) return []
  return Object.entries(node).flatMap(([key, value]) => {
    if (key !== "_errors" || !Array.isArray(value)) return readFieldErrors(value, [...path, key])
    return value.filter(isRecord).map((error) => ({
      field: path.join("."),
      code: String(error["code"]),
      message: String(error["message"]),
    }))
  })
}

/** Webhook and interaction tokens give access without the bot token: they must not reach logs. */
const hideToken = (path: string): string =>
  path.replace(/^(\/(?:webhooks|interactions)\/[^/?]+\/)[^/?]+/, "$1[token]")

/** Discord refused a request. */
export class RestError extends Error {
  override readonly name = "RestError"
  readonly method: RestMethod
  /** Path of the request, without webhook or interaction token. */
  readonly path: string
  /** HTTP status. */
  readonly status: number
  /** Error code of Discord, such as `50035`. */
  readonly code: number | undefined
  /** Fields refused by Discord. */
  readonly fields: readonly RestFieldError[]

  constructor(options: RestErrorOptions) {
    const body = isRecord(options.body) ? options.body : {}
    const code = typeof body["code"] === "number" ? body["code"] : undefined
    const reason = typeof body["message"] === "string" ? body["message"] : "No details from Discord"
    const path = hideToken(options.path)
    const fields = readFieldErrors(body["errors"])
    const lines = fields.map(({ field, message }) => `\n- ${field || "body"}: ${message}`)
    const codes = code === undefined ? `${options.status}` : `${options.status}, code ${code}`
    super(`${options.method} ${path} failed: ${reason} (${codes})${lines.join("")}`)
    this.method = options.method
    this.path = path
    this.status = options.status
    this.code = code
    this.fields = fields
  }
}
