import type { PermissionName } from "@glyria/core"
import { Permissions } from "@glyria/core"
import type { Duration } from "../duration.js"
import { parseDuration } from "../duration.js"

/** Time to wait between two uses, for each user, each guild, and everyone together. */
export interface CooldownOptions {
  /** Each user waits for their own last use. */
  user?: Duration
  /** Everyone in a guild waits for the last use in it. In direct messages, nobody waits. */
  guild?: Duration
  /** Everyone waits for the last use, wherever it was. */
  global?: Duration
}

/** Who a cooldown applies to. */
export type CooldownTarget = keyof CooldownOptions

/** Restrictions of a command or a component. */
export interface Guards {
  ownerOnly?: boolean
  guildOnly?: boolean
  permissions?: readonly PermissionName[]
  botPermissions?: readonly PermissionName[]
  /** In milliseconds. */
  cooldown?: Readonly<Partial<Record<CooldownTarget, number>>>
}

const targets = ["user", "guild", "global"] as const

const toCooldown = (cooldown: Duration | CooldownOptions): NonNullable<Guards["cooldown"]> => {
  if (typeof cooldown !== "object") return { user: parseDuration(cooldown) }
  const unknown = Object.keys(cooldown).find((key) => !targets.includes(key as CooldownTarget))
  if (unknown !== undefined) {
    throw new TypeError(`Unknown cooldown "${unknown}". Use "user", "guild" or "global".`)
  }
  const entries = targets.flatMap((target) => {
    const duration = cooldown[target]
    return duration === undefined ? [] : [[target, parseDuration(duration)] as const]
  })
  return Object.fromEntries(entries)
}

const checkNames = (names: readonly PermissionName[]): readonly PermissionName[] => {
  // Throws when a name does not exist, with the closest one.
  void new Permissions(names)
  return names
}

/** What can be restricted: commands, subcommands and components. */
export abstract class Guarded {
  /** @internal */
  protected readonly guards: Guards = {}

  /**
   * Makes users wait between two uses. Kept in the store, so a restart does not reset it. A
   * cooldown of a command is shared by its subcommands, unless they have their own.
   * @param cooldown - Time for each user, or a time for each target
   * @example
   * command.setCooldown("10s")
   * command.setCooldown({ user: "10s", guild: "2s" })
   */
  setCooldown(cooldown: Duration | CooldownOptions): this {
    this.guards.cooldown = toCooldown(cooldown)
    return this
  }

  /**
   * Refuses the users who lack a permission in the channel. It also refuses direct messages.
   *
   * It is checked at each use, and nobody can change it. For a command, see also
   * `setDefaultPermissions()`, which hides it and lets each server decide.
   * @example
   * command.requirePermissions(["BanMembers"])
   */
  requirePermissions(permissions: readonly PermissionName[]): this {
    this.guards.permissions = checkNames(permissions)
    return this
  }

  /** Explains what is missing when the bot lacks a permission in the channel. */
  requireBotPermissions(permissions: readonly PermissionName[]): this {
    this.guards.botPermissions = checkNames(permissions)
    return this
  }

  /** Only accepts the owner of the application, and the members of its team who can develop it. */
  setOwnerOnly(ownerOnly: boolean = true): this {
    this.guards.ownerOnly = ownerOnly
    return this
  }
}
