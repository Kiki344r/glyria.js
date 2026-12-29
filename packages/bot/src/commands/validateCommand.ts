import type {
  APIApplicationCommandOption,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
  RESTPostAPIContextMenuApplicationCommandsJSONBody,
} from "discord-api-types/v10"
import { ApplicationCommandOptionType, ApplicationCommandType } from "discord-api-types/v10"
import { lengthOf } from "../messages/shared/checks.js"
import { unknownLocales } from "./localizations.js"
import type { OptionData } from "./options/commandOption.js"

type CommandJSON =
  | RESTPostAPIChatInputApplicationCommandsJSONBody
  | RESTPostAPIContextMenuApplicationCommandsJSONBody

/** Translations as typed by the API, which also accepts `null`. */
type Translations = Readonly<Partial<Record<string, string | null>>> | null | undefined

/** Fields shared by commands, options and choices. */
interface Named {
  name: string
  name_localizations?: Translations
  description?: string
  description_localizations?: Translations
}

/** Reports a problem. `where` is empty for the command itself. */
type Report = (where: string, problem: string) => void

const chatName = /^[-_\u02BC\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u
const fileType = /^(?:image|video|audio|\.\w+(?:\.\w+)*)$/
const largest = 2 ** 53

const isChild = (option: APIApplicationCommandOption): boolean =>
  option.type === ApplicationCommandOptionType.Subcommand ||
  option.type === ApplicationCommandOptionType.SubcommandGroup

const checkName = (name: string, isMenu: boolean): string | undefined => {
  if (!name) return "has no name. Call setName()."
  if (isMenu) {
    return lengthOf(name) > 32
      ? `has a name of ${lengthOf(name)} characters, 32 at most.`
      : undefined
  }
  if (chatName.test(name)) {
    const lowercase = name.toLowerCase()
    return name === lowercase ? undefined : `must have a lowercase name: "${lowercase}".`
  }
  return `has an invalid name "${name}". Use 1 to 32 lowercase letters, digits, "-" or "_", without spaces.`
}

const checkDescription = (description: string): string | undefined => {
  if (!description) return "has no description. Call setDescription()."
  const length = lengthOf(description)
  return length > 100 ? `has a description of ${length} characters, 100 at most.` : undefined
}

const checkTexts = (report: Report, where: string, item: Named, isMenu: boolean): void => {
  const add = (problem: string | undefined, locale?: string): void => {
    if (problem) report(where, locale ? `${problem} (translation "${locale}")` : problem)
  }
  add(checkName(item.name, isMenu))
  if (!isMenu) add(checkDescription(item.description ?? ""))
  const names = item.name_localizations ?? {}
  const descriptions = item.description_localizations ?? {}
  for (const [locale, name] of Object.entries(names)) add(checkName(name ?? "", isMenu), locale)
  for (const [locale, text] of Object.entries(descriptions))
    add(checkDescription(text ?? ""), locale)
  for (const locale of new Set([...unknownLocales(names), ...unknownLocales(descriptions)])) {
    add(
      `is translated in "${locale}", which Discord does not know. Use a code such as "fr" or "en-US".`,
    )
  }
}

const checkRange = (
  report: Report,
  where: string,
  min: number | undefined,
  max: number | undefined,
  [lowest, highest]: readonly [min: number, max: number],
  isValid: (value: number) => boolean,
): void => {
  if (min !== undefined && !(isValid(min) && min >= lowest && min <= highest)) {
    report(where, `has an invalid minimum: ${min}.`)
  }
  if (max !== undefined && !(isValid(max) && max >= lowest && max <= highest)) {
    report(where, `has an invalid maximum: ${max}.`)
  }
  if (min !== undefined && max !== undefined && min > max) {
    report(where, `has a minimum (${min}) above its maximum (${max}).`)
  }
}

const checkChoices = (report: Report, where: string, option: OptionData): void => {
  const { choices, type } = option
  if (!choices) return
  if (option.autocomplete) {
    report(where, "cannot have both setChoices() and setAutocomplete(). Remove one.")
  }
  if (choices.length < 1 || choices.length > 25) {
    report(
      where,
      `has ${choices.length} choices, from 1 to 25 are accepted. Beyond, use setAutocomplete().`,
    )
  }
  for (const { name, value, name_localizations: names } of choices) {
    const texts = [name, ...Object.values(names ?? {})].map((text) => lengthOf(text ?? ""))
    if (texts.some((length) => length < 1 || length > 100)) {
      report(where, `has a choice whose name has not between 1 and 100 characters: "${name}".`)
    }
    if (typeof value === "string" ? lengthOf(value) > 100 : !isNumber(type, value)) {
      report(where, `has an invalid choice: ${value}.`)
    }
  }
}

const isNumber = (type: ApplicationCommandOptionType, value: number): boolean =>
  type === ApplicationCommandOptionType.Integer
    ? Number.isSafeInteger(value)
    : Math.abs(value) <= largest

const checkOption = (report: Report, where: string, option: OptionData): void => {
  checkTexts(report, where, option, false)
  checkChoices(report, where, option)
  const bounds = [-largest, largest] as const
  const { type } = option
  checkRange(report, where, option.min_value, option.max_value, bounds, (value) =>
    isNumber(type, value),
  )
  checkRange(report, where, option.min_length, option.max_length, [0, 6000], Number.isInteger)
  if (option.max_length === 0) report(where, "has an invalid maximum: 0.")
  if (option.channel_types?.length === 0) {
    report(where, "accepts no channel type. Give some to setChannelTypes(), or remove it.")
  }
  const { file_types: types = [] } = option
  if (types.length > 10) report(where, `has ${types.length} file types, 10 at most.`)
  const invalid = types.filter((name) => !fileType.test(name))
  if (invalid.length > 0) {
    report(
      where,
      `has an invalid file type "${invalid[0]}". Use "image", "video", "audio" or ".pdf".`,
    )
  }
}

/** Default and translated names must all be different. */
const checkUnique = (report: Report, where: string, options: readonly Named[]): void => {
  const defaults = options.map(({ name }) => name)
  const repeated = new Set(
    defaults.filter((name, index) => name && defaults.indexOf(name) !== index),
  )
  for (const name of repeated) report(where, `has two options or subcommands named "${name}".`)
  const seen = new Set<string>()
  for (const option of options) {
    for (const [locale, name] of Object.entries(option.name_localizations ?? {})) {
      const isOther = defaults.some((other) => other === name && other !== option.name)
      if (isOther || seen.has(`${locale} ${name}`)) {
        report(where, `has two options or subcommands named "${name}" in "${locale}".`)
      }
      seen.add(`${locale} ${name}`)
    }
  }
}

const checkOptions = (
  report: Report,
  path: string,
  options: readonly APIApplicationCommandOption[],
): void => {
  if (options.length > 25) report(path, `has ${options.length} options, 25 at most.`)
  checkUnique(report, path, options)
  if (options.some(isChild) && !options.every(isChild)) {
    report(path, "has both subcommands and options. Move the options to the subcommands.")
  }
  let optional: string | undefined
  for (const option of options) {
    const { name, type } = option
    if (type === ApplicationCommandOptionType.Subcommand) {
      const where = `${path} subcommand "${name}"`.trim()
      checkTexts(report, where, option, false)
      checkOptions(report, where, option.options ?? [])
    } else if (type === ApplicationCommandOptionType.SubcommandGroup) {
      const where = `group "${name}"`
      checkTexts(report, where, option, false)
      if (!option.options?.length) report(where, "is empty. Call addSubcommand() on it.")
      checkOptions(report, where, option.options ?? [])
    } else {
      const where = `${path} option "${name}"`.trim()
      checkOption(report, where, option as OptionData)
      if (!option.required) optional = name
      else if (optional !== undefined) {
        report(where, `is required, so it must be added before the optional one "${optional}".`)
      }
    }
  }
}

/** Longest version of a text, the one Discord counts. */
const longest = (text: string, localizations: Translations): number =>
  Math.max(...[text, ...Object.values(localizations ?? {})].map((value) => lengthOf(value ?? "")))

/** Characters of a command, as Discord counts them. */
const countCharacters = (
  item: Named & { options?: readonly Named[]; choices?: unknown },
): number => {
  const choices = (item.choices ?? []) as { name: string; value: unknown }[]
  return [
    longest(item.name, item.name_localizations),
    longest(item.description ?? "", item.description_localizations),
    ...(item.options ?? []).map(countCharacters),
    ...choices.map(
      (choice) =>
        longest(choice.name, (choice as Named).name_localizations) + lengthOf(String(choice.value)),
    ),
  ].reduce((sum, count) => sum + count, 0)
}

/**
 * Checks a command against the rules of Discord.
 * @throws When Discord would refuse it, with every problem to fix
 */
export const validateCommand = (command: CommandJSON): void => {
  const problems: string[] = []
  const report: Report = (where, problem) => problems.push(`${where || "the command"} ${problem}`)
  const isMenu =
    command.type === ApplicationCommandType.User || command.type === ApplicationCommandType.Message
  checkTexts(report, "", command, isMenu)
  if ("options" in command) checkOptions(report, "", command.options ?? [])
  const characters = countCharacters(command as Named)
  if (characters > 8000) {
    report(
      "",
      `has ${characters} characters in all its names, descriptions and choices, 8000 at most.`,
    )
  }
  if (problems.length === 0) return
  const name = `${isMenu ? "" : "/"}${command.name || "?"}`
  throw new TypeError(
    `Discord would refuse the command ${name}:\n${problems.map((problem) => `- ${problem}`).join("\n")}`,
  )
}
