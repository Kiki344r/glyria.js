/** Bit of every permission documented by Discord. */
const bits = {
  CreateInstantInvite: 0,
  KickMembers: 1,
  BanMembers: 2,
  Administrator: 3,
  ManageChannels: 4,
  ManageGuild: 5,
  AddReactions: 6,
  ViewAuditLog: 7,
  PrioritySpeaker: 8,
  Stream: 9,
  ViewChannel: 10,
  SendMessages: 11,
  SendTTSMessages: 12,
  ManageMessages: 13,
  EmbedLinks: 14,
  AttachFiles: 15,
  ReadMessageHistory: 16,
  MentionEveryone: 17,
  UseExternalEmojis: 18,
  ViewGuildInsights: 19,
  Connect: 20,
  Speak: 21,
  MuteMembers: 22,
  DeafenMembers: 23,
  MoveMembers: 24,
  UseVAD: 25,
  ChangeNickname: 26,
  ManageNicknames: 27,
  ManageRoles: 28,
  ManageWebhooks: 29,
  ManageGuildExpressions: 30,
  UseApplicationCommands: 31,
  RequestToSpeak: 32,
  ManageEvents: 33,
  ManageThreads: 34,
  CreatePublicThreads: 35,
  CreatePrivateThreads: 36,
  UseExternalStickers: 37,
  SendMessagesInThreads: 38,
  UseEmbeddedActivities: 39,
  ModerateMembers: 40,
  ViewCreatorMonetizationAnalytics: 41,
  UseSoundboard: 42,
  CreateGuildExpressions: 43,
  CreateEvents: 44,
  UseExternalSounds: 45,
  SendVoiceMessages: 46,
  SetVoiceChannelStatus: 48,
  SendPolls: 49,
  UseExternalApps: 50,
  PinMessages: 51,
  BypassSlowmode: 52,
} as const

/** Name of a permission, such as `BanMembers`. */
export type PermissionName = keyof typeof bits

/** Permissions, given by name or as a set. */
export type PermissionInput = Permissions | readonly PermissionName[]

const names = Object.keys(bits) as PermissionName[]

const bitOf = (name: PermissionName): bigint => {
  const bit = bits[name]
  if (bit !== undefined) return 1n << BigInt(bit)
  const wanted = String(name).toLowerCase().replaceAll("_", "")
  const match = names.find((known) => known.toLowerCase() === wanted)
  throw new TypeError(
    `Unknown permission "${name}".${match ? ` Did you mean "${match}"?` : ` Known permissions: ${names.join(", ")}.`}`,
  )
}

/**
 * A set of permissions that never changes.
 * @example
 * if (!member.permissions?.has("BanMembers")) return
 */
export class Permissions implements Iterable<PermissionName> {
  /** Bitfield used by Discord. Keeps the permissions Glyria does not know yet. */
  readonly bitfield: bigint

  /** @param value - Bitfield of Discord, or names of permissions */
  constructor(value: string | bigint | readonly PermissionName[] = 0n) {
    this.bitfield =
      typeof value === "object"
        ? value.reduce((bitfield, name) => bitfield | bitOf(name), 0n)
        : BigInt(value)
  }

  /** Whether every given permission is allowed. `Administrator` allows everything. */
  has(...permissions: readonly PermissionName[]): boolean {
    return this.missing(...permissions).length === 0
  }

  /**
   * Lists the given permissions that are not allowed.
   * @example
   * const missing = permissions.missing("BanMembers", "KickMembers") // ["KickMembers"]
   */
  missing(...permissions: readonly PermissionName[]): PermissionName[] {
    const missing = permissions.filter((name) => !(this.bitfield & bitOf(name)))
    return this.bitfield & bitOf("Administrator") ? [] : missing
  }

  /** Names of the permissions, without those that `Administrator` implies. */
  toArray(): PermissionName[] {
    return names.filter((name) => this.bitfield & bitOf(name))
  }

  [Symbol.iterator](): Iterator<PermissionName> {
    return this.toArray()[Symbol.iterator]()
  }

  /** Bitfield as a string, the format Discord expects. */
  toString(): string {
    return this.bitfield.toString()
  }

  /** Same as {@link Permissions.toString}, because JSON has no big integers. */
  toJSON(): string {
    return this.toString()
  }
}

/** Converts permissions to the format Discord expects. */
export const toPermissionBitfield = (permissions: PermissionInput): string =>
  (permissions instanceof Permissions ? permissions : new Permissions(permissions)).toString()
