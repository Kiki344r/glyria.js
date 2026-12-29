import type {
  APIGuildMember,
  APIRole,
  APITextChannel,
  APIThreadChannel,
  APIUser,
  GatewayGuildCreateDispatchData,
} from "discord-api-types/v10"
import { ChannelType } from "discord-api-types/v10"
import { fakeIds } from "./fakeIds.js"

/**
 * A user, as Discord sends it.
 * @param changes - Fields to replace
 */
export const fakeUser = (changes: Partial<APIUser> = {}): APIUser => ({
  id: fakeIds.user,
  username: "alice",
  discriminator: "0",
  global_name: "Alice",
  avatar: null,
  ...changes,
})

/**
 * A member. Add `guild_id` for the data of `GUILD_MEMBER_ADD`.
 * @param changes - Fields to replace
 */
export const fakeMember = (changes: Partial<APIGuildMember> = {}): APIGuildMember => ({
  user: fakeUser(),
  roles: [],
  joined_at: "2024-01-01T00:00:00.000Z",
  deaf: false,
  mute: false,
  flags: 0,
  ...changes,
})

/**
 * A role.
 * @param changes - Fields to replace
 */
export const fakeRole = (changes: Partial<APIRole> = {}): APIRole => ({
  id: fakeIds.role,
  name: "Moderator",
  color: 0,
  colors: { primary_color: 0, secondary_color: null, tertiary_color: null },
  hoist: false,
  position: 1,
  permissions: "0",
  managed: false,
  mentionable: false,
  flags: 0,
  ...changes,
})

/**
 * A text channel, as in `CHANNEL_CREATE`.
 * @param changes - Fields to replace
 */
export const fakeTextChannel = (
  changes: Partial<APITextChannel> = {},
): APITextChannel & { guild_id: string } => ({
  id: fakeIds.channel,
  type: ChannelType.GuildText,
  name: "general",
  position: 0,
  permission_overwrites: [],
  ...changes,
  guild_id: changes.guild_id ?? fakeIds.guild,
})

/**
 * A public thread, as in `THREAD_CREATE`.
 * @param changes - Fields to replace
 */
export const fakeThread = (
  changes: Partial<APIThreadChannel> = {},
): APIThreadChannel & { guild_id: string } =>
  ({
    id: fakeIds.thread,
    type: ChannelType.PublicThread,
    name: "help",
    parent_id: fakeIds.channel,
    owner_id: fakeIds.user,
    member_count: 1,
    message_count: 0,
    rate_limit_per_user: 0,
    thread_metadata: {
      archived: false,
      locked: false,
      auto_archive_duration: 1440,
      archive_timestamp: "2024-01-01T00:00:00.000Z",
    },
    ...changes,
    guild_id: changes.guild_id ?? fakeIds.guild,
  }) as APIThreadChannel & { guild_id: string }

/**
 * A guild with one channel and the `@everyone` role, as in `GUILD_CREATE`.
 * @param changes - Fields to replace
 */
export const fakeGuild = (
  changes: Partial<GatewayGuildCreateDispatchData> = {},
): GatewayGuildCreateDispatchData => {
  const id = changes.id ?? fakeIds.guild
  const guild: Partial<GatewayGuildCreateDispatchData> = {
    id,
    name: "Glyria",
    icon: null,
    splash: null,
    banner: null,
    description: null,
    owner_id: fakeIds.user,
    features: [],
    emojis: [],
    stickers: [],
    roles: [fakeRole({ id, name: "@everyone", position: 0 })],
    system_channel_id: null,
    joined_at: "2024-01-01T00:00:00.000Z",
    large: false,
    member_count: 1,
    members: [],
    channels: [fakeTextChannel({ guild_id: id })],
    threads: [],
    presences: [],
    voice_states: [],
    stage_instances: [],
    guild_scheduled_events: [],
    soundboard_sounds: [],
  }
  return { ...guild, ...changes } as GatewayGuildCreateDispatchData
}
