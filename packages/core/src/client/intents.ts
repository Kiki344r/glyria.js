/** Bit of every intent documented by Discord. */
const bits = {
  Guilds: 0,
  GuildMembers: 1,
  GuildModeration: 2,
  GuildExpressions: 3,
  GuildIntegrations: 4,
  GuildWebhooks: 5,
  GuildInvites: 6,
  GuildVoiceStates: 7,
  GuildPresences: 8,
  GuildMessages: 9,
  GuildMessageReactions: 10,
  GuildMessageTyping: 11,
  DirectMessages: 12,
  DirectMessageReactions: 13,
  DirectMessageTyping: 14,
  MessageContent: 15,
  GuildScheduledEvents: 16,
  AutoModerationConfiguration: 20,
  AutoModerationExecution: 21,
  GuildMessagePolls: 24,
  DirectMessagePolls: 25,
} as const

/**
 * Name of an intent: a group of events the bot wants to receive.
 *
 * `GuildMembers`, `GuildPresences` and `MessageContent` must also be enabled on the Bot page of
 * the Developer Portal.
 */
export type IntentName = keyof typeof bits

const names = Object.keys(bits) as IntentName[]

/** Whether an intent is part of a bitfield. */
export const hasIntent = (bitfield: number, name: IntentName): boolean =>
  (bitfield & (1 << bits[name])) !== 0

/**
 * Converts intents to the bitfield Discord expects.
 * @throws When a name does not exist
 */
export const toIntentBitfield = (intents: readonly IntentName[]): number => {
  if (!Array.isArray(intents)) {
    throw new TypeError('`intents` must be a list of names, such as ["Guilds", "GuildMessages"].')
  }
  return intents.reduce((bitfield, name: IntentName) => {
    if (Object.hasOwn(bits, name)) return bitfield | (1 << bits[name])
    const wanted = String(name).toLowerCase().replaceAll("_", "")
    const match = names.find((known) => known.toLowerCase() === wanted)
    const hint = match ? `Did you mean "${match}"?` : `Known intents: ${names.join(", ")}.`
    throw new TypeError(`Unknown intent "${name}". ${hint}`)
  }, 0)
}
