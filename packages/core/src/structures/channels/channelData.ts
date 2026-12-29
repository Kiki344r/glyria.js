import type {
  APIAnnouncementThreadChannel,
  APIDMChannel,
  APIGroupDMChannel,
  APIGuildCategoryChannel,
  APIGuildForumChannel,
  APIGuildMediaChannel,
  APIGuildStageVoiceChannel,
  APIGuildVoiceChannel,
  APINewsChannel,
  APIPrivateThreadChannel,
  APIPublicThreadChannel,
  APITextChannel,
  Snowflake,
} from "discord-api-types/v10"

/** Discord sometimes leaves the guild out: Glyria always adds it. */
type InGuild<Data> = Data & { guild_id: Snowflake }

/** Text or announcement channel as sent by Discord. */
export type TextChannelData = InGuild<APITextChannel | APINewsChannel>

/** Voice or stage channel as sent by Discord. */
export type VoiceChannelData = InGuild<APIGuildVoiceChannel | APIGuildStageVoiceChannel>

/** Forum or media channel as sent by Discord. */
export type ForumChannelData = InGuild<APIGuildForumChannel | APIGuildMediaChannel>

/** Category as sent by Discord. */
export type CategoryChannelData = InGuild<APIGuildCategoryChannel>

/** Channel of a guild, except threads, as sent by Discord. */
export type GuildChannelData =
  | TextChannelData
  | VoiceChannelData
  | ForumChannelData
  | CategoryChannelData

/** Thread as sent by Discord. */
export type ThreadChannelData = InGuild<
  APIAnnouncementThreadChannel | APIPublicThreadChannel | APIPrivateThreadChannel
>

/** Direct message channel as sent by Discord. */
export type DMChannelData = APIDMChannel | APIGroupDMChannel
