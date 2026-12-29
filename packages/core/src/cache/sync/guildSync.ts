import type { APIRole, GatewayGuildCreateDispatchData } from "discord-api-types/v10"
import type { GuildData } from "../../structures/guild.js"
import { omit } from "../../structures/omit.js"
import { memberCacheId } from "../cache.js"
import { settle } from "../cacheAccess.js"
import type { CacheSyncs } from "./cacheSync.js"

/** Fields that later events do not keep up to date, or that are kept as objects of their own. */
const temporaryFields = [
  "channels",
  "guild_scheduled_events",
  "large",
  "member_count",
  "members",
  "presences",
  "soundboard_sounds",
  "stage_instances",
  "threads",
  "unavailable",
  "voice_states",
] as const satisfies (keyof GatewayGuildCreateDispatchData)[]

/** Replaces, adds or removes a role in the list of a guild. */
const withRole = (guild: GuildData, roleId: string, role?: APIRole): GuildData => {
  const others = guild.roles.filter(({ id }) => id !== roleId)
  return { ...guild, roles: role ? [...others, role] : others }
}

export const guildSyncs: CacheSyncs<
  | "READY"
  | "GUILD_CREATE"
  | "GUILD_UPDATE"
  | "GUILD_DELETE"
  | "GUILD_EMOJIS_UPDATE"
  | "GUILD_STICKERS_UPDATE"
  | "GUILD_ROLE_CREATE"
  | "GUILD_ROLE_UPDATE"
  | "GUILD_ROLE_DELETE"
> = {
  // A cache can outlive the session: guilds left in the meantime are only visible here.
  READY: {
    kinds: ["guild"],
    async run({ guilds }, { cache, shardId, shardCount }) {
      const current = new Set(guilds.map(({ id }) => id))
      const cached = await cache.list("guild")
      const left = cached.filter(
        ({ id }) =>
          !current.has(id) && Number((BigInt(id) >> 22n) % BigInt(shardCount)) === shardId,
      )
      await settle(left.map(({ id }) => cache.deleteGuild(id)))
    },
  },
  GUILD_CREATE: {
    kinds: ["guild", "channel", "role", "member", "user"],
    async run(data, { cache, followsMembers, userId }) {
      const { id } = data
      // Changes made during an outage or an old session were never sent.
      await cache.deleteGuild(id)
      const channels = [...data.channels, ...data.threads]
      const members = data.members.filter(({ user }) => followsMembers || user.id === userId)
      await settle([
        cache.set("guild", id, omit(data, temporaryFields), id),
        ...channels.map((channel) =>
          cache.set("channel", channel.id, { ...channel, guild_id: id }, id),
        ),
        ...data.roles.map((role) => cache.set("role", role.id, role, id)),
        ...members.map((member) =>
          cache.set("member", memberCacheId(id, member.user.id), member, id),
        ),
        ...data.members.map(({ user }) => cache.set("user", user.id, user)),
      ])
    },
  },
  GUILD_UPDATE: {
    kinds: ["guild", "role"],
    async run(data, { cache }) {
      const previous = await cache.get("guild", data.id)
      await settle([
        // Fields only sent by GUILD_CREATE, such as the date the bot joined, are kept.
        cache.set("guild", data.id, { ...previous, ...data }, data.id),
        ...data.roles.map((role) => cache.set("role", role.id, role, data.id)),
      ])
      return previous
    },
  },
  GUILD_DELETE: {
    kinds: ["guild", "channel", "role", "member", "message"],
    async run({ id, unavailable }, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("guild", id) : undefined
      if (!unavailable) await cache.deleteGuild(id)
      return previous
    },
  },
  GUILD_EMOJIS_UPDATE: {
    kinds: ["guild"],
    async run({ guild_id: id, emojis }, { cache }) {
      const guild = await cache.get("guild", id)
      if (guild) await cache.set("guild", id, { ...guild, emojis }, id)
      return guild?.emojis
    },
  },
  GUILD_STICKERS_UPDATE: {
    kinds: ["guild"],
    async run({ guild_id: id, stickers }, { cache }) {
      const guild = await cache.get("guild", id)
      if (guild) await cache.set("guild", id, { ...guild, stickers }, id)
      return guild?.stickers
    },
  },
  GUILD_ROLE_CREATE: {
    kinds: ["guild", "role"],
    async run({ guild_id: guildId, role }, { cache }) {
      await settle([
        cache.set("role", role.id, role, guildId),
        cache.update("guild", guildId, (guild) => withRole(guild, role.id, role), guildId),
      ])
    },
  },
  GUILD_ROLE_UPDATE: {
    kinds: ["guild", "role"],
    async run({ guild_id: guildId, role }, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("role", role.id) : undefined
      await settle([
        cache.set("role", role.id, role, guildId),
        cache.update("guild", guildId, (guild) => withRole(guild, role.id, role), guildId),
      ])
      return previous
    },
  },
  GUILD_ROLE_DELETE: {
    kinds: ["guild", "role"],
    async run({ guild_id: guildId, role_id: roleId }, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("role", roleId) : undefined
      await settle([
        cache.delete("role", roleId),
        cache.update("guild", guildId, (guild) => withRole(guild, roleId), guildId),
      ])
      return previous
    },
  },
}
