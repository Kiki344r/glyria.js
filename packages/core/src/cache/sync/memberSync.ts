import type { APIGuildMember } from "discord-api-types/v10"
import { memberCacheId } from "../cache.js"
import { settle } from "../cacheAccess.js"
import type { CacheSyncs } from "./cacheSync.js"

export const memberSyncs: CacheSyncs<
  | "GUILD_MEMBER_ADD"
  | "GUILD_MEMBER_UPDATE"
  | "GUILD_MEMBER_REMOVE"
  | "GUILD_MEMBERS_CHUNK"
  | "USER_UPDATE"
> = {
  GUILD_MEMBER_ADD: {
    kinds: ["member", "user"],
    async run({ guild_id: guildId, ...member }, { cache }) {
      await settle([
        cache.set("member", memberCacheId(guildId, member.user.id), member, guildId),
        cache.set("user", member.user.id, member.user),
      ])
    },
  },
  GUILD_MEMBER_UPDATE: {
    kinds: ["member", "user"],
    async run({ guild_id: guildId, ...changes }, { cache }) {
      const id = memberCacheId(guildId, changes.user.id)
      const previous = await cache.get("member", id)
      // Discord leaves some fields out, such as the voice state.
      const member = { deaf: false, mute: false, flags: 0, ...previous, ...changes }
      await settle([
        cache.set("member", id, member as APIGuildMember, guildId),
        cache.set("user", changes.user.id, changes.user),
      ])
      return previous
    },
  },
  GUILD_MEMBER_REMOVE: {
    kinds: ["member"],
    async run({ guild_id: guildId, user }, { cache, wantsPrevious }) {
      const id = memberCacheId(guildId, user.id)
      const previous = wantsPrevious ? await cache.get("member", id) : undefined
      await cache.delete("member", id)
      return previous
    },
  },
  GUILD_MEMBERS_CHUNK: {
    kinds: ["member", "user"],
    async run({ guild_id: guildId, members }, { cache, followsMembers }) {
      const kept = followsMembers ? members : []
      await settle([
        ...kept.map((member) =>
          cache.set("member", memberCacheId(guildId, member.user.id), member, guildId),
        ),
        ...members.map(({ user }) => cache.set("user", user.id, user)),
      ])
    },
  },
  USER_UPDATE: {
    kinds: ["user"],
    async run(user, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("user", user.id) : undefined
      await cache.set("user", user.id, user)
      return previous
    },
  },
}
