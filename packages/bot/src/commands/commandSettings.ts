import type { PermissionName } from "@glyria/core"
import { toPermissionBitfield } from "@glyria/core"
import type { RESTPostAPIApplicationCommandsJSONBody } from "discord-api-types/v10"
import { ApplicationIntegrationType, InteractionContextType } from "discord-api-types/v10"

/** Where a command can be used: in a server, in the messages of the bot, or in other ones. */
export type CommandLocation = keyof typeof InteractionContextType

/** How the application must be installed: in a server, or by a user for themselves. */
export type InstallationType = keyof typeof ApplicationIntegrationType

/** Settings of a command that Discord applies itself. */
export interface CommandSettings {
  defaultPermissions?: readonly PermissionName[]
  locations?: readonly CommandLocation[]
  installationTypes?: readonly InstallationType[]
  nsfw?: boolean
}

const toNumbers = <Name extends string>(
  command: string,
  values: Readonly<Record<Name, number>>,
  names: readonly Name[],
): number[] =>
  names.map((name) => {
    const value: unknown = values[name]
    if (typeof value === "number") return value
    const known = Object.keys(values).filter((key) => Number.isNaN(Number(key)))
    throw new TypeError(`${command}: "${name}" does not exist. Use one of: ${known.join(", ")}.`)
  })

/** Converts the settings to the format of Discord. */
export const toSettingsJSON = (
  command: string,
  settings: CommandSettings,
  guildOnly: boolean | undefined,
): Pick<
  RESTPostAPIApplicationCommandsJSONBody,
  "default_member_permissions" | "contexts" | "integration_types" | "nsfw"
> => {
  const { defaultPermissions, installationTypes, nsfw } = settings
  if (guildOnly && settings.locations) {
    throw new TypeError(
      `${command} has both setGuildOnly() and setLocations(), which contradict each other. Remove one.`,
    )
  }
  const locations = guildOnly ? (["Guild"] as const) : settings.locations
  return {
    ...(defaultPermissions && {
      default_member_permissions: toPermissionBitfield(defaultPermissions),
    }),
    ...(locations && { contexts: toNumbers(command, InteractionContextType, locations) }),
    ...(installationTypes && {
      integration_types: toNumbers(command, ApplicationIntegrationType, installationTypes),
    }),
    ...(nsfw && { nsfw }),
  }
}
