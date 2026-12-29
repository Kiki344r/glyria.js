import { lengthOf } from "../messages/shared/checks.js"
import { reservedPrefix } from "../context/sessions/sessionId.js"

/**
 * Parameters of an ID, by name: `{ id: string }` for `ticket/:id/close`.
 * @typeParam Id - ID given to `setId()`
 */
export type ComponentParams<Id extends string> = Id extends `${infer Part}/${infer Rest}`
  ? { [Name in ParamName<Part> | keyof ComponentParams<Rest>]: string }
  : { [Name in ParamName<Id>]: string }

type ParamName<Part extends string> = Part extends `:${infer Name}` ? Name : never

const maxLength = 100

// A parameter can contain the separator: `%` and `/` are escaped, the rest stays short.
const escape = (value: string): string => value.replaceAll("%", "%25").replaceAll("/", "%2F")
const unescape = (value: string): string => value.replaceAll("%2F", "/").replaceAll("%25", "%")

/** An ID with parameters, such as `ticket/:id/close`. */
export class IdPattern {
  readonly segments: readonly string[]
  /** Two patterns with the same shape would match the same IDs. */
  readonly shape: string

  /** @throws When the ID cannot be used */
  constructor(readonly id: string) {
    this.segments = id.split("/")
    this.shape = this.segments.map((segment) => (segment.startsWith(":") ? ":" : segment)).join("/")
    const refuse = (problem: string): never => {
      throw new TypeError(`The component ID "${id}" ${problem}`)
    }
    if (this.segments.includes("")) {
      refuse('has an empty part. Write parts separated by "/", such as "ticket/:id/close".')
    }
    if (id.startsWith(reservedPrefix)) refuse(`starts with "${reservedPrefix}", kept for Glyria.`)
    const names = this.segments.filter((segment) => segment.startsWith(":"))
    if (names.includes(":")) refuse('has a parameter without a name. Write it as ":id".')
    if (new Set(names).size < names.length) refuse("uses the same parameter twice. Rename one.")
    const fixed = lengthOf(
      this.segments.map((part) => (part.startsWith(":") ? "x" : part)).join("/"),
    )
    if (fixed > maxLength) refuse(`leaves no room: Discord accepts ${maxLength} characters.`)
  }

  /** Whether the ID has no parameter. */
  get fixed(): boolean {
    return this.shape === this.id
  }

  /** A custom ID that matches, to check what uses one. */
  get example(): string {
    return this.segments.map((segment) => (segment.startsWith(":") ? "x" : segment)).join("/")
  }

  /** @throws When a value is missing, or when the result is too long */
  create(params: Readonly<Record<string, string>>): string {
    const customId = this.segments
      .map((segment) => {
        if (!segment.startsWith(":")) return segment
        const value: unknown = params[segment.slice(1)]
        if (value !== undefined && value !== null && value !== "") return escape(String(value))
        throw new TypeError(
          `The component "${this.id}" needs a value for "${segment.slice(1)}": customId({ ${segment.slice(1)}: "…" }).`,
        )
      })
      .join("/")
    const length = lengthOf(customId)
    if (length <= maxLength) return customId
    throw new RangeError(
      `The custom ID of the component "${this.id}" has ${length} characters, Discord accepts ${maxLength}. Keep the data in the store, and only put its key in the ID.`,
    )
  }

  /** Reads the parameters of a custom ID. `undefined` when it does not match. */
  parse(customId: string): Record<string, string> | undefined {
    const parts = customId.split("/")
    if (parts.length !== this.segments.length) return undefined
    const params: [string, string][] = []
    for (const [index, segment] of this.segments.entries()) {
      const part = parts[index] ?? ""
      if (segment.startsWith(":")) params.push([segment.slice(1), unescape(part)])
      else if (segment !== part) return undefined
    }
    return Object.fromEntries(params)
  }
}
