import type { LocaleString } from "discord-api-types/v10"
import { Locale } from "discord-api-types/v10"

/**
 * Translations of a name or a description, by language of Discord. The other languages show the
 * default text.
 * @example
 * command.setNameLocalizations({ fr: "bannir", de: "bannen" })
 */
export type Localizations = { readonly [Language in LocaleString]?: string }

const locales = new Set<string>(Object.values(Locale))

/** Languages Discord does not know. */
export const unknownLocales = (localizations: object): string[] =>
  Object.keys(localizations).filter((locale) => !locales.has(locale))
