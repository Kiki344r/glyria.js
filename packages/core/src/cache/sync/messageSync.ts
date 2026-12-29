import type { APIMessage, APIReaction } from "discord-api-types/v10"
import { memberCacheId } from "../cache.js"
import type { CacheAccess } from "../cacheAccess.js"
import { settle } from "../cacheAccess.js"
import type { CacheSyncs } from "./cacheSync.js"

type Reactions = readonly APIReaction[]
type ReactionEmoji = APIReaction["emoji"]

const isSameEmoji = (first: ReactionEmoji, second: ReactionEmoji): boolean =>
  first.id ? first.id === second.id : !second.id && first.name === second.name

const updateReactions = (
  cache: CacheAccess,
  { message_id: id, guild_id: guildId }: { message_id: string; guild_id?: string },
  change: (reactions: Reactions) => APIReaction[],
): Promise<void> =>
  cache.update(
    "message",
    id,
    (message) => ({ ...message, reactions: change(message.reactions ?? []) }),
    guildId,
  )

interface ReactionChange {
  emoji: ReactionEmoji
  burst: boolean
  /** Whether the bot reacted. */
  me: boolean
  /** 1 when a reaction is added, -1 when it is removed. */
  step: 1 | -1
}

const countReaction = (
  reactions: Reactions,
  { emoji, burst, me, step }: ReactionChange,
): APIReaction[] => {
  const found = reactions.find((reaction) => isSameEmoji(reaction.emoji, emoji))
  const reaction = found ?? {
    emoji,
    count: 0,
    count_details: { burst: 0, normal: 0 },
    me: false,
    me_burst: false,
    burst_colors: [],
  }
  const { count_details: details } = reaction
  const updated: APIReaction = {
    ...reaction,
    count: reaction.count + step,
    count_details: {
      burst: details.burst + (burst ? step : 0),
      normal: details.normal + (burst ? 0 : step),
    },
    me: me && !burst ? step === 1 : reaction.me,
    me_burst: me && burst ? step === 1 : reaction.me_burst,
  }
  const replaced = found
    ? reactions.map((other) => (other === found ? updated : other))
    : [...reactions, updated]
  return replaced.filter(({ count }) => count > 0)
}

export const messageSyncs: CacheSyncs<
  | "MESSAGE_CREATE"
  | "MESSAGE_UPDATE"
  | "MESSAGE_DELETE"
  | "MESSAGE_DELETE_BULK"
  | "MESSAGE_REACTION_ADD"
  | "MESSAGE_REACTION_REMOVE"
  | "MESSAGE_REACTION_REMOVE_ALL"
  | "MESSAGE_REACTION_REMOVE_EMOJI"
> = {
  MESSAGE_CREATE: {
    kinds: ["message", "member", "user"],
    async run(message, { cache, followsMembers }) {
      const { id, author, member, guild_id: guildId } = message
      const writes = [cache.set("message", id, message as APIMessage, guildId)]
      // The author of a webhook message is not a real user.
      if (!message.webhook_id) writes.push(cache.set("user", author.id, author))
      if (member && guildId !== undefined && followsMembers) {
        const memberId = memberCacheId(guildId, author.id)
        writes.push(cache.set("member", memberId, { ...member, user: author }, guildId))
      }
      await settle(writes)
    },
  },
  MESSAGE_UPDATE: {
    kinds: ["message"],
    async run(message, { cache, wantsPrevious }) {
      const { id, guild_id: guildId } = message
      const previous = wantsPrevious ? await cache.get("message", id) : undefined
      await cache.set("message", id, message as APIMessage, guildId)
      return previous
    },
  },
  MESSAGE_DELETE: {
    kinds: ["message"],
    async run({ id }, { cache, wantsPrevious }) {
      const previous = wantsPrevious ? await cache.get("message", id) : undefined
      await cache.delete("message", id)
      return previous
    },
  },
  MESSAGE_DELETE_BULK: {
    kinds: ["message"],
    async run({ ids }, { cache, wantsPrevious }) {
      const previous = wantsPrevious
        ? await Promise.all(ids.map((id) => cache.get("message", id)))
        : []
      await settle(ids.map((id) => cache.delete("message", id)))
      return previous.flatMap((message) => message ?? [])
    },
  },
  MESSAGE_REACTION_ADD: {
    kinds: ["message"],
    run: (data, { cache, userId }) =>
      updateReactions(cache, data, (reactions) =>
        countReaction(reactions, { ...data, me: data.user_id === userId, step: 1 }),
      ),
  },
  MESSAGE_REACTION_REMOVE: {
    kinds: ["message"],
    run: (data, { cache, userId }) =>
      updateReactions(cache, data, (reactions) =>
        countReaction(reactions, { ...data, me: data.user_id === userId, step: -1 }),
      ),
  },
  MESSAGE_REACTION_REMOVE_ALL: {
    kinds: ["message"],
    run: (data, { cache }) => updateReactions(cache, data, () => []),
  },
  MESSAGE_REACTION_REMOVE_EMOJI: {
    kinds: ["message"],
    run: (data, { cache }) =>
      updateReactions(cache, data, (reactions) =>
        reactions.filter(({ emoji }) => !isSameEmoji(emoji, data.emoji)),
      ),
  },
}
