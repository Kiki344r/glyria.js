import type { CategoryChannelData } from "./channelData.js"
import { GuildChannel } from "./guildChannel.js"

/** Category that groups up to 50 channels. */
export class CategoryChannel extends GuildChannel<CategoryChannelData> {}
