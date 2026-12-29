import type {
  AnyChannel,
  Attachment,
  CategoryChannel,
  ChannelType,
  DMChannel,
  ForumChannel,
  OtherChannel,
  TextChannel,
  ThreadChannel,
  VoiceChannel,
} from "@glyria/core"
import type { FileUploadType } from "discord-api-types/v10"
import type { RetypedOption } from "./commandOption.js"
import { CommandOption } from "./commandOption.js"

/** Class of a channel, by its type. */
export type ChannelOfType<Type extends ChannelType> = Type extends
  | ChannelType.GuildText
  | ChannelType.GuildAnnouncement
  ? TextChannel
  : Type extends ChannelType.GuildVoice | ChannelType.GuildStageVoice
    ? VoiceChannel
    : Type extends ChannelType.GuildForum | ChannelType.GuildMedia
      ? ForumChannel
      : Type extends ChannelType.GuildCategory
        ? CategoryChannel
        : Type extends
              | ChannelType.AnnouncementThread
              | ChannelType.PublicThread
              | ChannelType.PrivateThread
          ? ThreadChannel
          : Type extends ChannelType.DM | ChannelType.GroupDM
            ? DMChannel
            : OtherChannel

/** A boolean, user, role or mentionable option. */
export class BasicOption<
  Name extends string = never,
  Value = never,
  Required extends boolean = false,
> extends CommandOption<"basic", Name, Value, Required> {}

/** A channel option. */
export class ChannelOption<
  Name extends string = never,
  Value = AnyChannel,
  Required extends boolean = false,
> extends CommandOption<"channel", Name, Value, Required> {
  /**
   * Only offers these types of channels. They become the type of the option.
   * @example
   * option.setChannelTypes([ChannelType.GuildText]) // ctx.options.channel is a TextChannel
   */
  setChannelTypes<const Type extends ChannelType>(
    types: readonly Type[],
  ): RetypedOption<"channel", Name, ChannelOfType<Type>, Required> {
    this.data.channel_types = [...types]
    return this as unknown as RetypedOption<"channel", Name, ChannelOfType<Type>, Required>
  }
}

/** A file option. */
export class AttachmentOption<
  Name extends string = never,
  Value = Attachment,
  Required extends boolean = false,
> extends CommandOption<"attachment", Name, Value, Required> {
  /**
   * Only offers these files, 10 types at most. Discord only looks at the name of the file: check
   * its content yourself.
   * @param types - `image`, `video`, `audio`, or an extension such as `.pdf`
   */
  setFileTypes(types: readonly FileUploadType[]): this {
    this.data.file_types = [...types]
    return this
  }
}
