/** Stops with an error that names the element and says how to fix it. */
export const fail = (element: string, problem: string): never => {
  throw new TypeError(`${element}: ${problem}`)
}

/** Name of an element in errors, such as `Button "confirm"`. */
export const named = (kind: string, name: string | undefined): string =>
  name ? `${kind} "${name.length > 40 ? `${name.slice(0, 40)}…` : name}"` : kind

/** Characters as Discord counts them: an emoji is one, not two. */
export const lengthOf = (text: string): number => [...text].length

/** Checks a required text. */
export const checkText = (element: string, field: string, text: string, max: number): void => {
  if (typeof text !== "string" || text.length === 0) {
    fail(element, `\`${field}\` is required. Give it a text.`)
  }
  checkMaxLength(element, field, text, max)
}

/** Checks the length of a text that can be left out. */
export const checkMaxLength = (
  element: string,
  field: string,
  text: string | undefined,
  max: number,
): void => {
  if (text === undefined) return
  const length = lengthOf(text)
  if (length > max) {
    fail(element, `\`${field}\` has ${length} characters, the limit is ${max}. Shorten it.`)
  }
}

/** Checks the size of a list. */
export const checkCount = (
  element: string,
  things: string,
  count: number,
  min: number,
  max: number,
): void => {
  if (count < min) fail(element, `it has ${count} ${things}, at least ${min} needed. Add more.`)
  if (count > max) fail(element, `it has ${count} ${things}, the limit is ${max}. Remove some.`)
}

/** Checks a whole number that can be left out. */
export const checkRange = (
  element: string,
  field: string,
  value: number | undefined,
  min: number,
  max: number,
): void => {
  if (value === undefined || (Number.isInteger(value) && value >= min && value <= max)) return
  fail(element, `\`${field}\` is ${value}, it must be a whole number from ${min} to ${max}.`)
}

export const checkCustomId = (element: string, customId: string): void =>
  checkText(element, "customId", customId, 100)

/** Checks that no value is used twice. */
export const checkUnique = (element: string, field: string, values: readonly string[]): void => {
  const duplicate = values.find((value, index) => values.indexOf(value) !== index)
  if (duplicate !== undefined) {
    fail(element, `two elements have the ${field} "${duplicate}". Give each one its own.`)
  }
}

/**
 * Checks how many values a user must and can pick.
 * @param defaultMax - What Discord uses when `maxValues` is left out
 * @param limit - Highest `maxValues` allowed
 */
export const checkValueRange = (
  element: string,
  range: { minValues?: number; maxValues?: number },
  defaultMax: number,
  limit: number,
): void => {
  checkRange(element, "minValues", range.minValues, 0, limit)
  checkRange(element, "maxValues", range.maxValues, 1, limit)
  const min = range.minValues ?? 1
  const max = range.maxValues ?? defaultMax
  if (min > max) {
    fail(element, `\`minValues\` (${min}) is above \`maxValues\` (${max}). Raise \`maxValues\`.`)
  }
}

/** In a modal, Discord accepts no minimum of 0 for a component that must be answered. */
export const checkOptionalMinimum = (
  element: string,
  minValues: number | undefined,
  required: boolean | undefined,
): void => {
  if (minValues === 0 && required !== false) {
    fail(element, "`minValues: 0` needs `required: false` in a modal. Add it.")
  }
}
