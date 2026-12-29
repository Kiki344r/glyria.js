import { RestError } from "@glyria/core"

/** Errors of Discord whose message does not say what to do. */
const hints: Readonly<Record<number, string>> = {
  10062:
    "Discord accepts the first response during 3 seconds. Something blocked the bot for too long, or it was too far behind.",
  40060:
    "Something else already responded. Check that the bot does not run twice, and that the handler does not respond through ctx.api.",
}

/** A command, a component or an event failed. The original error is in `cause`. */
export class HandlerError extends Error {
  override readonly name = "HandlerError"

  /**
   * @param handler - What failed, such as `/role add` or `button ticket/:id/close`
   * @param cause - What it threw
   */
  constructor(
    readonly handler: string,
    cause: unknown,
  ) {
    const reason = cause instanceof Error ? cause.message : String(cause)
    const hint = cause instanceof RestError ? hints[cause.code ?? 0] : undefined
    super(`${handler} failed: ${reason}${hint ? `\n${hint}` : ""}`, { cause })
  }
}
