import type { APIAllowedMentions, Snowflake } from "discord-api-types/v10"
import { AllowedMentionsTypes } from "discord-api-types/v10"

/**
 * Who a message can notify. Mentions that are not allowed are still displayed.
 *
 * Without this option, a message only notifies the users it mentions: `@everyone`, `@here` and
 * roles stay silent, so that text written by a user can never notify a whole server.
 * @example
 * await channel.send({ content: "<@&123> A match starts!", allowedMentions: { roles: ["123"] } })
 */
export interface AllowedMentions {
  /** Every mentioned user, none, or only these IDs. Defaults to `true`. */
  users?: boolean | readonly Snowflake[]
  /** Every mentioned role, none, or only these IDs. Defaults to `false`. */
  roles?: boolean | readonly Snowflake[]
  /** `@everyone` and `@here`. Defaults to `false`. */
  everyone?: boolean
  /** Author of the message being replied to. Defaults to `true`. */
  repliedUser?: boolean
}

/**
 * Converts mentions to the format Discord expects. It refuses a type present both in `parse` and
 * as a list of IDs.
 */
export const toAllowedMentions = (mentions: AllowedMentions | false = {}): APIAllowedMentions => {
  if (mentions === false) return { parse: [], replied_user: false }
  const { users = true, roles = false, everyone = false, repliedUser = true } = mentions
  const parse: AllowedMentionsTypes[] = []
  if (users === true) parse.push(AllowedMentionsTypes.User)
  if (roles === true) parse.push(AllowedMentionsTypes.Role)
  if (everyone) parse.push(AllowedMentionsTypes.Everyone)
  return {
    parse,
    ...(typeof users === "object" && { users: [...users] }),
    ...(typeof roles === "object" && { roles: [...roles] }),
    replied_user: repliedUser,
  }
}
