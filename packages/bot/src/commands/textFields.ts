import type { Localizations } from "./localizations.js"

/** Names and descriptions of a command, a subcommand or a group. */
export interface TextFields {
  name: string
  description: string
  nameLocalizations?: Localizations
  descriptionLocalizations?: Localizations
}

/** Converts names and descriptions to the format of Discord. */
export const toTextJSON = (text: TextFields) => ({
  name: text.name,
  ...(text.nameLocalizations && { name_localizations: text.nameLocalizations }),
  description: text.description,
  ...(text.descriptionLocalizations && {
    description_localizations: text.descriptionLocalizations,
  }),
})
