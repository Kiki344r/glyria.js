/** `ManageMessages` to `Manage Messages`. */
const readable = (names: readonly string[]): string =>
  names.map((name) => name.replace(/([a-z])([A-Z])/g, "$1 $2")).join(", ")

/** What Glyria itself says to users. Never contains internals of the bot. */
export const userTexts = {
  failed: "Something went wrong. Try again later.",
  ownerOnly: "Only the owner of the bot can use this.",
  guildOnly: "This only works in a server.",
  missingPermissions: (names: readonly string[]) =>
    `You need these permissions: ${readable(names)}.`,
  missingBotPermissions: (names: readonly string[]) =>
    `The bot needs these permissions here: ${readable(names)}.`,
  // Discord shows this date in the language of the user, and keeps it up to date.
  cooldown: (end: number) => `Not so fast. Try again <t:${Math.ceil(end / 1000)}:R>.`,
  unknownCommand: "This command is no longer available.",
  unknownComponent: "This no longer works.",
  otherUser: (userId: string) => `Only <@${userId}> can use this.`,
  expired: "This is no longer active. Start again.",
  cancelled: "Cancelled.",
} as const
