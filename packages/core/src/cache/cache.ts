import type {
  APIChannel,
  APIGuildMember,
  APIMessage,
  APIRole,
  APIUser,
} from "discord-api-types/v10"
import type { GuildData } from "../structures/guild.js"

/** Objects a cache can keep, by kind. */
export interface CacheEntries {
  /** Without its channels and members, which are kept on their own. */
  guild: GuildData
  /** Active threads included. */
  channel: APIChannel
  role: APIRole
  /** Identified by {@link memberCacheId}, because a user has one member per guild. */
  member: APIGuildMember
  user: APIUser
  message: APIMessage
}

/** Kind of object kept in a cache. */
export type CacheKind = keyof CacheEntries

/**
 * Keeps Discord objects. Reads are always asynchronous, so that a cache can live in another
 * process.
 *
 * The client fills the cache from the events, in their order. A kind is only kept when the bot has
 * the intents that keep it up to date.
 */
export interface Cache {
  /** Kinds to keep, so that the others cost nothing. Every kind when omitted. */
  readonly kinds?: readonly CacheKind[]
  /** Reads an object. Resolves to `undefined` when it is not cached, and never calls Discord. */
  get<Kind extends CacheKind>(kind: Kind, id: string): Promise<CacheEntries[Kind] | undefined>
  /**
   * Adds or replaces an object.
   * @param guildId - Guild of the object, needed by `list` and `deleteGuild`
   */
  set<Kind extends CacheKind>(
    kind: Kind,
    id: string,
    value: CacheEntries[Kind],
    guildId?: string,
  ): Promise<void>
  /** Removes an object. */
  delete(kind: CacheKind, id: string): Promise<void>
  /** Reads every cached object of a kind, or only those of a guild. */
  list<Kind extends CacheKind>(kind: Kind, guildId?: string): Promise<CacheEntries[Kind][]>
  /** Removes a guild and everything in it, after the bot left it. */
  deleteGuild(guildId: string): Promise<void>
}

/** ID of a member in a {@link Cache}. */
export const memberCacheId = (guildId: string, userId: string): string => `${guildId}:${userId}`
