import type { CacheAdapter } from "./cache.js"

/** Content of `glyria.config.ts`. */
export interface GlyriaConfig {
  /** Cache used by the client. None by default. */
  cache?: CacheAdapter
  /** Colors of styled replies. */
  theme?: ThemeConfig
}

/** Colors of styled replies. */
export interface ThemeConfig {
  /** Used by {@link CommandContext.success}. */
  successColor?: string
  /** Used by {@link CommandContext.error}. */
  errorColor?: string
}

/** Colors used when {@link ThemeConfig} does not set them. */
export declare const defaultTheme: Required<ThemeConfig>

/** Version of Glyria.js in use. */
export declare const version: string

/**
 * Types your configuration file.
 * @param config - Your configuration
 * @returns The same object, unchanged
 */
export declare function defineGlyriaConfig(config: GlyriaConfig): GlyriaConfig
