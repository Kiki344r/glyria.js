/** A request failed, or the connection with the Go side was lost. */
export class SocketError extends Error {
  override readonly name = "SocketError"

  /**
   * @param code - Identifies the failure, such as `closed` or `unknown_method`
   * @param message - Explanation for the developer
   * @param data - Details that depend on the code
   */
  constructor(
    readonly code: string,
    message: string,
    readonly data?: unknown,
    options?: ErrorOptions,
  ) {
    super(message, options)
  }
}
