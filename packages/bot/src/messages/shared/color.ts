import { fail } from "./checks.js"

/** A color as written in CSS, `"#5865F2"`, or as a number, `0x5865F2`. */
export type ColorInput = string | number

/** Converts a color to the number Discord expects. */
export const toColor = (element: string, color: ColorInput | undefined): number | undefined => {
  if (color === undefined) return undefined
  if (typeof color === "string") {
    if (/^#[0-9a-f]{6}$/i.test(color)) return Number.parseInt(color.slice(1), 16)
  } else if (Number.isInteger(color) && color >= 0 && color <= 0xffffff) {
    return color
  }
  return fail(element, `"${color}" is not a color. Write it like "#5865F2" or 0x5865F2.`)
}
