const portal = "https://discord.com/developers/applications"

/**
 * Finds the bot token: the given one, or `TOKEN` from the environment.
 * @throws When there is no token, or when it cannot be one
 */
export const resolveToken = (token: string | undefined = process.env["TOKEN"]): string => {
  const trimmed = token?.trim()
  if (!trimmed) {
    throw new Error(
      `No bot token found. Set TOKEN in the environment (or in your .env file), or pass \`token\` to GlyriaClient. Copy it from the Bot page of ${portal}.`,
    )
  }
  if (/\s/.test(trimmed)) {
    throw new Error(
      'The bot token contains a space. Copy only the token, without "Bot " in front of it.',
    )
  }
  return trimmed
}
