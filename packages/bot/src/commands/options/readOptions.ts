import type { GlyriaClient } from "@glyria/core"
import type {
  APIApplicationCommandInteractionDataBasicOption,
  APIApplicationCommandInteractionDataOption,
  APIChatInputApplicationCommandInteractionData,
} from "discord-api-types/v10"
import { ApplicationCommandOptionType } from "discord-api-types/v10"
import { ResolvedObjects } from "../../context/resolvedObjects.js"
import type { InteractionInput } from "../../context/route.js"
import type { OptionData } from "./commandOption.js"

/** An option filled in by the user. */
export type FilledOption = APIApplicationCommandInteractionDataBasicOption

/** Finds which subcommand was used, and its options. */
export const findSubcommand = (
  options: readonly APIApplicationCommandInteractionDataOption[] = [],
): { path: string[]; options: FilledOption[] } => {
  const [first] = options
  if (
    first?.type === ApplicationCommandOptionType.Subcommand ||
    first?.type === ApplicationCommandOptionType.SubcommandGroup
  ) {
    const { path, options: filled } = findSubcommand(first.options)
    return { path: [first.name, ...path], options: filled }
  }
  return { path: [], options: options as FilledOption[] }
}

const toValue = (option: FilledOption, resolved: ResolvedObjects): unknown => {
  switch (option.type) {
    case ApplicationCommandOptionType.User:
      return resolved.user(option.value)
    case ApplicationCommandOptionType.Role:
      return resolved.role(option.value)
    case ApplicationCommandOptionType.Mentionable:
      return resolved.mentionable(option.value)
    case ApplicationCommandOptionType.Channel:
      return resolved.channel(option.value)
    case ApplicationCommandOptionType.Attachment:
      return resolved.attachment(option.value)
    default:
      return option.value
  }
}

/**
 * Reads the options filled in by the user, with their objects.
 * @param name - Command, for errors
 * @param definitions - Options of the command
 * @throws When Discord has another version of the command, which its types would not match
 */
export const readOptions = (
  client: GlyriaClient,
  interaction: InteractionInput,
  name: string,
  definitions: readonly OptionData[],
): Record<string, unknown> => {
  const data = interaction.data as APIChatInputApplicationCommandInteractionData
  const resolved = new ResolvedObjects(client, interaction.guild_id, data.resolved)
  const { options } = findSubcommand(data.options)
  const filled = new Map(options.map((option) => [option.name, option]))
  // `fromEntries` also works for an option named like a property of every object.
  return Object.fromEntries(
    definitions.map((definition) => {
      const option = filled.get(definition.name)
      const outdated = option ? option.type !== definition.type : definition.required
      if (outdated) {
        throw new Error(
          `Discord has another version of ${name}: the option "${definition.name}" ${option ? "has another type" : "is missing"}. Run \`glyria deploy\` to update it.`,
        )
      }
      return [definition.name, option && toValue(option, resolved)]
    }),
  )
}
