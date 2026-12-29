import type { APIChannel, Snowflake } from "discord-api-types/v10"
import { ChannelType } from "discord-api-types/v10"
import type { GlyriaClient } from "../../client/glyriaClient.js"
import { CategoryChannel } from "./categoryChannel.js"
import { DMChannel } from "./dmChannel.js"
import { ForumChannel } from "./forumChannel.js"
import { OtherChannel } from "./otherChannel.js"
import { TextChannel } from "./textChannel.js"
import { ThreadChannel } from "./threadChannel.js"
import { VoiceChannel } from "./voiceChannel.js"

/** Channel that accepts messages. */
export type SendableChannel = TextChannel | VoiceChannel | ThreadChannel | DMChannel

/** Channel that belongs to a guild. */
export type GuildBasedChannel =
  | TextChannel
  | VoiceChannel
  | ForumChannel
  | CategoryChannel
  | ThreadChannel

/** Every kind of channel. */
export type AnyChannel = GuildBasedChannel | DMChannel | OtherChannel

/**
 * Creates the channel that matches the kind sent by Discord. A kind that does not exist yet gives
 * an {@link OtherChannel}.
 * @param guildId - Guild of the channel, used when Discord leaves it out
 */
export const createChannel = (
  client: GlyriaClient,
  data: APIChannel,
  guildId?: Snowflake,
): AnyChannel => {
  const known = "guild_id" in data ? data.guild_id : undefined
  // Checked by the `type` below, which TypeScript cannot link to a spread object.
  const raw = (guildId === undefined || known ? data : { ...data, guild_id: guildId }) as never
  switch (data.type) {
    case ChannelType.GuildText:
    case ChannelType.GuildAnnouncement:
      return new TextChannel(client, raw)
    case ChannelType.GuildVoice:
    case ChannelType.GuildStageVoice:
      return new VoiceChannel(client, raw)
    case ChannelType.GuildForum:
    case ChannelType.GuildMedia:
      return new ForumChannel(client, raw)
    case ChannelType.GuildCategory:
      return new CategoryChannel(client, raw)
    case ChannelType.AnnouncementThread:
    case ChannelType.PublicThread:
    case ChannelType.PrivateThread:
      return new ThreadChannel(client, raw)
    case ChannelType.DM:
    case ChannelType.GroupDM:
      return new DMChannel(client, raw)
    default:
      return new OtherChannel(client, raw)
  }
}
