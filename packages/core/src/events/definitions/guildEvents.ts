import type { APIAuditLogEntry, APISticker, Snowflake } from "discord-api-types/v10"
import { Emoji } from "../../structures/emoji.js"
import { Guild } from "../../structures/guild.js"
import { Role } from "../../structures/role.js"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** Events about guilds, their roles and their emojis. */
export interface GuildEvents {
  /**
   * A guild is available: the bot joined it, or Discord finished loading it. Check `joined`
   * before welcoming a new server, because every guild is sent each time a session starts.
   * @example
   * client.on("guildCreate", async ({ guild, joined }) => {
   *   if (joined) await guild.systemChannel?.send("Thanks for adding me!")
   * })
   */
  guildCreate: EventBase & {
    readonly guild: Guild
    /**
     * Whether the bot really joined the guild. `false` at startup and after an outage.
     *
     * After a restart that kept the session open, Glyria did not receive the list of the guilds:
     * it then checks that the bot joined less than a minute ago, with the clock of the machine.
     * Two cases cannot be known: a guild joined while the bot was offline (`false`, see
     * {@link Guild.joinedAt}), and a guild sent twice within that minute (`true` twice).
     */
    readonly joined: boolean
  }
  /** The settings of a guild changed. */
  guildUpdate: EventBase & {
    readonly guild: Guild
    /** Guild before the change, when a cache had it. */
    readonly previous: Guild | undefined
  }
  /**
   * The bot is no longer in a guild, or the guild is down.
   * @example
   * client.on("guildDelete", async ({ guildId, left }) => {
   *   if (left) await deleteSettings(guildId)
   * })
   */
  guildDelete: EventBase & {
    readonly guildId: Snowflake
    /** Whether the bot left or was removed. `false` during an outage: the guild will come back. */
    readonly left: boolean
    /** Guild before the event, when a cache had it. */
    readonly previous: Guild | undefined
  }
  /** An action was added to the audit log. Needs the `ViewAuditLog` permission. */
  guildAuditLogEntryCreate: EventBase & {
    readonly guildId: Snowflake
    /** Entry as sent by Discord. */
    readonly entry: APIAuditLogEntry
  }
  /** Emojis were added, changed or removed. */
  guildEmojisUpdate: EventBase & {
    readonly guildId: Snowflake
    /** Every emoji of the guild. */
    readonly emojis: readonly Emoji[]
    /** Emojis before the change, when a cache had the guild. */
    readonly previous: readonly Emoji[] | undefined
  }
  /** Stickers were added, changed or removed. */
  guildStickersUpdate: EventBase & {
    readonly guildId: Snowflake
    /** Every sticker of the guild, as sent by Discord. */
    readonly stickers: readonly APISticker[]
    /** Stickers before the change, when a cache had the guild. */
    readonly previous: readonly APISticker[] | undefined
  }
  /** A role was created. */
  guildRoleCreate: EventBase & { readonly role: Role }
  /** A role changed. */
  guildRoleUpdate: EventBase & {
    readonly role: Role
    /** Role before the change, when a cache had it. */
    readonly previous: Role | undefined
  }
  /** A role was deleted. */
  guildRoleDelete: EventBase & {
    readonly guildId: Snowflake
    readonly roleId: Snowflake
    /** Role before it was deleted, when a cache had it. */
    readonly previous: Role | undefined
  }
}

export const guildEvents: EventDefinitions<
  | "GUILD_CREATE"
  | "GUILD_UPDATE"
  | "GUILD_DELETE"
  | "GUILD_AUDIT_LOG_ENTRY_CREATE"
  | "GUILD_EMOJIS_UPDATE"
  | "GUILD_STICKERS_UPDATE"
  | "GUILD_ROLE_CREATE"
  | "GUILD_ROLE_UPDATE"
  | "GUILD_ROLE_DELETE"
> = {
  GUILD_CREATE: {
    intents: ["Guilds"],
    build: (guild, { client, joined }) => ({ guild: new Guild(client, guild), joined }),
  },
  GUILD_UPDATE: {
    intents: ["Guilds"],
    build: (guild, { client, previous }) => ({
      guild: new Guild(client, guild),
      previous: previous && new Guild(client, previous),
    }),
  },
  GUILD_DELETE: {
    intents: ["Guilds"],
    build: ({ id, unavailable }, { client, previous }) => ({
      guildId: id,
      left: !unavailable,
      previous: previous && new Guild(client, previous),
    }),
  },
  GUILD_AUDIT_LOG_ENTRY_CREATE: {
    intents: ["GuildModeration"],
    build: ({ guild_id: guildId, ...entry }) => ({ guildId, entry }),
  },
  GUILD_EMOJIS_UPDATE: {
    intents: ["GuildExpressions"],
    build: ({ guild_id: guildId, emojis }, { previous }) => ({
      guildId,
      emojis: emojis.map((emoji) => new Emoji(emoji)),
      previous: previous?.map((emoji) => new Emoji(emoji)),
    }),
  },
  GUILD_STICKERS_UPDATE: {
    intents: ["GuildExpressions"],
    build: ({ guild_id: guildId, stickers }, { previous }) => ({ guildId, stickers, previous }),
  },
  GUILD_ROLE_CREATE: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, role }, { client }) => ({ role: new Role(client, guildId, role) }),
  },
  GUILD_ROLE_UPDATE: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, role }, { client, previous }) => ({
      role: new Role(client, guildId, role),
      previous: previous && new Role(client, guildId, previous),
    }),
  },
  GUILD_ROLE_DELETE: {
    intents: ["Guilds"],
    build: ({ guild_id: guildId, role_id: roleId }, { client, previous }) => ({
      guildId,
      roleId,
      previous: previous && new Role(client, guildId, previous),
    }),
  },
}
