import { isDeepStrictEqual } from "node:util"
import { type Json, normalizeCommand, type Scope } from "./normalizeCommand.js"

/** An app has at most one of these. Discord creates it for apps with an Activity. */
const entryPointType = 4

export interface ChangedCommand {
  name: string
  /** What changed, such as `option reason: description`. */
  changes: string[]
}

/** What a deployment changes. Commands are designated as users see them. */
export interface CommandsDiff {
  added: string[]
  changed: ChangedCommand[]
  removed: string[]
  unchanged: number
  /** Body to send, which replaces every command. */
  body: object[]
}

/** Slash commands have a `/`. The other types can have the same name. */
export const displayName = (command: object): string => {
  const { type = 1, name } = command as { type?: number; name: string }
  if (type === 1) return `/${name}`
  return `${name} (${type === 2 ? "user" : type === 3 ? "message" : "entry point"} command)`
}

/**
 * Compares the commands of the bot with the ones Discord has.
 * @param local - Commands of the bot
 * @param remote - Commands of Discord, with their localizations
 */
export const diffCommands = (
  local: readonly object[],
  remote: readonly object[],
  scope: Scope,
): CommandsDiff => {
  const known = new Map(remote.map((command) => [displayName(command), command]))
  const diff: CommandsDiff = { added: [], changed: [], removed: [], unchanged: 0, body: [...local] }
  for (const command of local) {
    const name = displayName(command)
    const previous = known.get(name)
    known.delete(name)
    if (!previous) {
      diff.added.push(name)
      continue
    }
    const changes = compare(normalizeCommand(command, scope), normalizeCommand(previous, scope))
    if (changes.length) diff.changed.push({ name, changes })
    else diff.unchanged++
  }
  const hasEntryPoint = local.some((command) => (command as Json)["type"] === entryPointType)
  for (const [name, command] of known) {
    // The bot did not create it, and the Activity cannot be opened without it.
    if ((command as Json)["type"] === entryPointType && !hasEntryPoint) {
      diff.body.push(normalizeCommand(command, scope))
    } else diff.removed.push(name)
  }
  return diff
}

const labels: Record<string, string> = {
  default_member_permissions: "permissions",
  name_localizations: "translated names",
  description_localizations: "translated descriptions",
  integration_types: "installation types",
  nsfw: "age restriction",
}

const label = (field: string): string => labels[field] ?? field.replaceAll("_", " ")

/** Names the fields that differ between two normalized commands or options. */
const compare = (next: Json, previous: Json, prefix = ""): string[] => {
  const names = new Set([...Object.keys(next), ...Object.keys(previous)])
  return [...names].flatMap((name) => {
    if (isDeepStrictEqual(next[name], previous[name])) return []
    if (name !== "options") return `${prefix}${label(name)}`
    return compareOptions((next[name] ?? []) as Json[], (previous[name] ?? []) as Json[], prefix)
  })
}

const compareOptions = (next: readonly Json[], previous: readonly Json[], prefix: string) => {
  const before = new Map(previous.map((option) => [option["name"], option]))
  const changes: string[] = []
  for (const option of next) {
    const old = before.get(option["name"])
    before.delete(option["name"])
    if (old) changes.push(...compare(option, old, `${prefix}option ${option["name"]}: `))
    else changes.push(`${prefix}new option ${option["name"]}`)
  }
  for (const name of before.keys()) changes.push(`${prefix}option ${name} removed`)
  return changes.length ? changes : [`${prefix}order of the options`]
}
