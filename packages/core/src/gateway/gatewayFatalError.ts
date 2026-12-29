const reasons: Record<number, string> = {
  4004: "Discord rejected the bot token. Copy a new one from the Bot page of the Developer Portal.",
  4010: "The shard ID or the number of shards is invalid.",
  4011: "The bot is in too many guilds for a single shard (2,500 at most). It must use sharding.",
  4012: "Discord no longer accepts this gateway version. Update Glyria.js.",
  4013: "The intents are invalid. Check the value of `intents`.",
  4014: "The bot asks for a privileged intent it is not allowed to use. Enable it on the Bot page of the Developer Portal, or remove it from `intents`.",
}

/** Discord closed the connection for a reason that reconnecting cannot fix. */
export class GatewayFatalError extends Error {
  override readonly name = "GatewayFatalError"

  /**
   * @param closeCode - Close code sent by Discord
   * @param shardId - Shard that was closed
   */
  constructor(
    readonly closeCode: number,
    readonly shardId: number,
  ) {
    const reason = reasons[closeCode] ?? "Discord closed the connection."
    super(`${reason} (shard ${shardId}, close code ${closeCode})`)
  }
}
