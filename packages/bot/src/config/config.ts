import type { Cache, IntentName, PresenceOptions, Store } from "@glyria/core"

/** Colors of the styled replies, such as `#57F287`. */
export interface ThemeConfig {
  /** Color of `ctx.success()`. */
  successColor?: string
  /** Color of `ctx.error()`. */
  errorColor?: string
  /** Color of `ctx.info()` and `ctx.loading()`. */
  primaryColor?: string
}

/** Content of `glyria.config.ts`. */
export interface GlyriaConfig {
  /** Events the bot wants to receive. Slash commands and components need none. */
  intents?: readonly IntentName[]
  /** Status and activity shown when the bot starts. */
  presence?: PresenceOptions
  /** Cache of the bot. None by default. */
  cache?: Cache
  /** Keeps cooldowns, sessions and your own data. A file in `.glyria/` by default. */
  store?: Store
  /** Colors of the styled replies. */
  theme?: ThemeConfig
}

/**
 * Types your configuration file.
 * @param config - Your configuration
 * @returns The same object
 * @example
 * import { defineGlyriaConfig } from "@glyria/bot"
 *
 * export default defineGlyriaConfig({
 *   intents: ["Guilds", "GuildMessages"],
 * })
 */
export const defineGlyriaConfig = (config: GlyriaConfig): GlyriaConfig => config
