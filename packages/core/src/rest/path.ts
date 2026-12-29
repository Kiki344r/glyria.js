/**
 * Builds an API path. Every value is encoded, so that an ID typed by a user can never reach
 * another endpoint.
 * @example
 * path`/channels/${channelId}/messages`
 */
export const path = (strings: TemplateStringsArray, ...values: readonly string[]): string =>
  strings.reduce((result, text, index) => {
    const value = values[index - 1]
    // JavaScript callers can pass undefined, and dot segments would change the endpoint.
    if (!value || value === "." || value === "..") {
      const route = strings.raw.join("{id}")
      throw new TypeError(`Cannot call ${route}: "${value ?? "undefined"}" is not a valid ID.`)
    }
    return result + encodeURIComponent(value) + text
  })

/** Audit log reason of a request, left out when there is none. */
export const withReason = (reason: string | undefined): { reason?: string } =>
  reason === undefined ? {} : { reason }
