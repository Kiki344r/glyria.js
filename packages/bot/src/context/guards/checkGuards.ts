import type { Store } from "@glyria/core"
import type { InteractionContext } from "../interactionContext.js"
import { Refusal } from "../refusal.js"
import type { GuardScope } from "../route.js"
import { userTexts } from "../userTexts.js"
import type { CooldownTarget } from "./guards.js"
import { isOwner } from "./owners.js"

/**
 * Checks who uses a handler, and where.
 * @throws A `Refusal` that explains it to the user
 */
export const checkAccess = async (
  context: InteractionContext,
  scopes: readonly GuardScope[],
): Promise<void> => {
  for (const { guards } of scopes) {
    const { permissions, botPermissions } = guards
    if (guards.ownerOnly && !(await isOwner(context.client, context.user.id))) {
      throw new Refusal(userTexts.ownerOnly)
    }
    if ((guards.guildOnly || permissions?.length) && !context.member) {
      throw new Refusal(userTexts.guildOnly)
    }
    if (permissions) {
      const missing = context.member?.permissions?.missing(...permissions) ?? permissions
      if (missing.length > 0) throw new Refusal(userTexts.missingPermissions(missing))
    }
    if (botPermissions) {
      const missing = context.botPermissions.missing(...botPermissions)
      if (missing.length > 0) throw new Refusal(userTexts.missingBotPermissions(missing))
    }
  }
}

/** Starts a cooldown. Resolves to the end of the current one when it is already running. */
const start = async (store: Store, key: string, ttl: number): Promise<number | undefined> => {
  for (;;) {
    if (await store.setIfAbsent(key, Date.now() + ttl, { ttl })) return undefined
    const end = await store.get<number>(key)
    // It can end between the two reads: then it is free again.
    if (end !== undefined) return end
  }
}

/**
 * Starts the cooldowns of the most precise scope that has some.
 * @throws A `Refusal` when one is already running. Then none is started
 */
export const startCooldowns = async (
  context: InteractionContext,
  scopes: readonly GuardScope[],
): Promise<void> => {
  const scope = [...scopes].reverse().find(({ guards }) => guards.cooldown)
  if (!scope) return
  const { store } = context
  const ids: Record<CooldownTarget, string | undefined> = {
    user: context.user.id,
    guild: context.guildId,
    global: "all",
  }
  const started: string[] = []
  for (const [target, ttl] of Object.entries(scope.guards.cooldown ?? {})) {
    const id = ids[target as CooldownTarget]
    if (id === undefined) continue
    const key = `glyria:cooldown:${scope.name}:${target}:${id}`
    const end = await start(store, key, ttl)
    if (end !== undefined) {
      await Promise.all(started.map((other) => store.delete(other)))
      throw new Refusal(userTexts.cooldown(end))
    }
    started.push(key)
  }
}
