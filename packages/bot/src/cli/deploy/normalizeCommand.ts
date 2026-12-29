/** A command or an option, as sent by the bot or by Discord. */
export type Json = Record<string, unknown>

/** Fields Discord adds to a command, and the older names of others. */
const discordOnly = new Set([
  "id",
  "application_id",
  "guild_id",
  "version",
  "name_localized",
  "description_localized",
  "default_permission",
  "dm_permission",
])

/** Lists whose order means nothing. */
const unordered = new Set(["channel_types", "file_types", "integration_types", "contexts"])

const guildInstall = 0
const userInstall = 1
const privateChannel = 2
const allContexts = [0, 1, privateChannel]

/** Values that mean the same as a missing field. `0` is not one: it can be a minimum. */
const isDefault = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === false ||
  value === "" ||
  (typeof value === "object" && Object.keys(value).length === 0)

/** Removes the defaults, and sorts what has no order, at every level. */
const clean = (value: unknown, key = ""): unknown => {
  if (Array.isArray(value)) {
    const items = value.map((item) => clean(item))
    return unordered.has(key) ? items.sort() : items
  }
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .map(([name, content]) => [name, clean(content, name)] as const)
      .filter(([, content]) => !isDefault(content))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )
}

/** Where the commands are registered. */
export interface Scope {
  /** Server of the commands. `undefined` for every server. */
  guildId?: string | undefined
  /** Installation types of the application, which its commands use by default. */
  installTypes: readonly number[]
}

/**
 * Rewrites a command so that two equal commands have the same content, whether they come from the
 * bot or from Discord, which adds defaults.
 */
export const normalizeCommand = (command: object, scope: Scope): Json => {
  const entries = Object.entries(command).filter(([name]) => !discordOnly.has(name))
  const content = Object.fromEntries(entries) as Json
  content["type"] ??= 1
  if (scope.guildId !== undefined) {
    // These only exist for global commands.
    delete content["integration_types"]
    delete content["contexts"]
  } else {
    const types = [...((content["integration_types"] as number[] | null) ?? scope.installTypes)]
    const contexts = (content["contexts"] as number[] | null) ?? allContexts
    content["integration_types"] = types.length ? types : [guildInstall]
    // Private channels mean nothing for a command that users cannot install.
    content["contexts"] = types.includes(userInstall)
      ? [...contexts]
      : contexts.filter((context) => context !== privateChannel)
  }
  return clean(content) as Json
}
