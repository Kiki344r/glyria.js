import type { ChannelType } from "discord-api-types/v10"
import type { ChannelData } from "./channel.js"
import { Channel } from "./channel.js"

/** Data of a channel Glyria does not cover. */
export interface OtherChannelData extends ChannelData {
  /** Can be a number missing from `ChannelType`, for a kind added since this version. */
  type: ChannelType.GuildDirectory
  [key: string]: unknown
}

/**
 * Channel Glyria does not cover: a directory, or a kind added by Discord since this version. Read
 * its data with `raw`.
 */
export class OtherChannel extends Channel<OtherChannelData> {}
