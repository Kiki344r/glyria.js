import type {
  GatewayGuildMembersChunkPresence,
  GatewayPresenceUpdateDispatchData,
  Snowflake,
} from "discord-api-types/v10"
import type { MemberData } from "../../structures/member.js"
import { Member } from "../../structures/member.js"
import { User } from "../../structures/user.js"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** A user was banned or unbanned. */
export interface BanPayload extends EventBase {
  readonly guildId: Snowflake
  readonly user: User
}

/** Events about the members of a guild. */
export interface MemberEvents {
  /** A user joined a guild. Discord can also send it for a user who was already a member. */
  guildMemberAdd: EventBase & { readonly member: Member }
  /**
   * A member changed: nickname, roles, timeout, or their user. Without the `GuildMembers` intent,
   * it is only sent for the bot.
   */
  guildMemberUpdate: EventBase & {
    readonly member: Member
    /** Member before the change, when a cache had it. */
    readonly previous: Member | undefined
  }
  /** A user left a guild, or was kicked or banned. */
  guildMemberRemove: EventBase & {
    readonly guildId: Snowflake
    readonly user: User
    /** Member before the event, when a cache had it. */
    readonly previous: Member | undefined
  }
  /** Discord answered a request for members. Large answers come in several parts. */
  guildMembersChunk: EventBase & {
    readonly guildId: Snowflake
    readonly members: readonly Member[]
    /** Place of this part, from 0 to `chunkCount - 1`. */
    readonly chunkIndex: number
    readonly chunkCount: number
    /** Requested IDs that are not members. */
    readonly notFound: readonly Snowflake[]
    /** Text given in the request, to find which one is answered. */
    readonly nonce: string | undefined
    /** Presences, when they were requested, as sent by Discord. */
    readonly presences: readonly GatewayGuildMembersChunkPresence[]
  }
  /** A user was banned. Needs the `BanMembers` or `ViewAuditLog` permission. */
  guildBanAdd: BanPayload
  /** A user was unbanned. Needs the `BanMembers` or `ViewAuditLog` permission. */
  guildBanRemove: BanPayload
  /** The status or the activity of a user changed. */
  presenceUpdate: EventBase & {
    readonly guildId: Snowflake
    readonly userId: Snowflake
    /**
     * Presence as sent by Discord. Discord does not check it: any field can be missing or have an
     * unexpected type, except `user.id`.
     */
    readonly presence: GatewayPresenceUpdateDispatchData
  }
}

export const memberEvents: EventDefinitions<
  | "GUILD_MEMBER_ADD"
  | "GUILD_MEMBER_UPDATE"
  | "GUILD_MEMBER_REMOVE"
  | "GUILD_MEMBERS_CHUNK"
  | "GUILD_BAN_ADD"
  | "GUILD_BAN_REMOVE"
  | "PRESENCE_UPDATE"
> = {
  GUILD_MEMBER_ADD: {
    intents: ["GuildMembers"],
    build: ({ guild_id: guildId, ...member }, { client }) => ({
      member: new Member(client, guildId, member),
    }),
  },
  GUILD_MEMBER_UPDATE: {
    intents: ["GuildMembers"],
    build: ({ guild_id: guildId, ...member }, { client, previous }) => ({
      member: new Member(client, guildId, member as MemberData),
      previous: previous && new Member(client, guildId, previous),
    }),
  },
  GUILD_MEMBER_REMOVE: {
    intents: ["GuildMembers"],
    build: ({ guild_id: guildId, user }, { client, previous }) => ({
      guildId,
      user: new User(client, user),
      previous: previous && new Member(client, guildId, previous),
    }),
  },
  GUILD_MEMBERS_CHUNK: {
    intents: [],
    build: (data, { client }) => ({
      guildId: data.guild_id,
      members: data.members.map((member) => new Member(client, data.guild_id, member)),
      chunkIndex: data.chunk_index,
      chunkCount: data.chunk_count,
      notFound: (data.not_found ?? []) as Snowflake[],
      nonce: data.nonce,
      presences: data.presences ?? [],
    }),
  },
  GUILD_BAN_ADD: {
    intents: ["GuildModeration"],
    build: ({ guild_id: guildId, user }, { client }) => ({ guildId, user: new User(client, user) }),
  },
  GUILD_BAN_REMOVE: {
    intents: ["GuildModeration"],
    build: ({ guild_id: guildId, user }, { client }) => ({ guildId, user: new User(client, user) }),
  },
  PRESENCE_UPDATE: {
    intents: ["GuildPresences"],
    build: (presence) => ({
      guildId: presence.guild_id,
      userId: presence.user.id,
      presence,
    }),
  },
}
