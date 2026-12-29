const units = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const

/** A time span: milliseconds, or a number with its unit, such as `"30s"`, `"5m"`, `"2h"` or `"1d"`. */
export type Duration = number | `${number}${keyof typeof units}`

/**
 * Converts a duration to milliseconds.
 * @throws When it is not a positive duration
 */
export const parseDuration = (duration: Duration): number => {
  const [, value, unit] = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/.exec(String(duration)) ?? []
  const milliseconds =
    typeof duration === "number" ? duration : Number(value) * units[unit as keyof typeof units]
  if (Number.isFinite(milliseconds) && milliseconds > 0) return milliseconds
  throw new TypeError(
    `"${duration}" is not a duration. Write a number and its unit, such as "30s", "5m", "2h" or "1d".`,
  )
}
