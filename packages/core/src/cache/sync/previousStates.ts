import type {
  APIChannel,
  APIEmoji,
  APIGuildMember,
  APIMessage,
  APIRole,
  APISticker,
  APIUser,
} from "discord-api-types/v10"
import type { GuildData } from "../../structures/guild.js"

/** State read from the cache before an event changes it, by event. */
export interface PreviousStates {
  CHANNEL_UPDATE: APIChannel
  GUILD_DELETE: GuildData
  GUILD_EMOJIS_UPDATE: APIEmoji[]
  GUILD_MEMBER_REMOVE: APIGuildMember
  GUILD_MEMBER_UPDATE: APIGuildMember
  GUILD_ROLE_DELETE: APIRole
  GUILD_ROLE_UPDATE: APIRole
  GUILD_STICKERS_UPDATE: APISticker[]
  GUILD_UPDATE: GuildData
  MESSAGE_DELETE: APIMessage
  MESSAGE_DELETE_BULK: APIMessage[]
  MESSAGE_UPDATE: APIMessage
  THREAD_DELETE: APIChannel
  THREAD_UPDATE: APIChannel
  USER_UPDATE: APIUser
}
