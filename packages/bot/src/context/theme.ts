import type { ThemeConfig } from "../config/config.js"
import { toColor } from "../messages/shared/color.js"

/** Colors of the styled replies, as numbers. */
export interface Theme {
  readonly success: number
  readonly error: number
  readonly primary: number
}

/**
 * Reads the colors of the configuration.
 * @throws When a color is not valid
 */
export const toTheme = (config: ThemeConfig = {}): Theme => ({
  success: toColor("theme.successColor", config.successColor) ?? 0x57f287,
  error: toColor("theme.errorColor", config.errorColor) ?? 0xed4245,
  primary: toColor("theme.primaryColor", config.primaryColor) ?? 0x5865f2,
})
