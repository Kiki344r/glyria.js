import type { InteractionMessageOptions } from "@glyria/core"
import { actionRow } from "../../messages/components/actionRow.js"
import { button } from "../../messages/components/button.js"
import type { Duration } from "../duration.js"
import { parseDuration } from "../duration.js"
import type { InteractionContext } from "../interactionContext.js"
import type { InteractionInput, Route } from "../route.js"
import { userTexts } from "../userTexts.js"
import { createSessionId, reservedPrefix, toCustomId, toSessionKey } from "./sessionId.js"

/** Options of `ctx.confirm()`. */
export interface ConfirmOptions {
  /** Text of the button that accepts. Defaults to `Confirm`. */
  confirmLabel?: string
  /** Text of the button that refuses. Defaults to `Cancel`. */
  cancelLabel?: string
  /** Shown instead of the question when the user refuses. Defaults to `Cancelled.` */
  cancelledText?: string
  /** Shows the button that accepts in red. Defaults to `false`. */
  danger?: boolean
  /** Only show the question to the user. Defaults to `false`. */
  ephemeral?: boolean
  /** Time to answer. Defaults to 15 minutes. */
  timeout?: Duration
}

/** What is kept until the answer. */
export interface ConfirmSession {
  /** Name of the route that asked. */
  route: string
  /** What the user had given, such as the options of the command. */
  input: InteractionInput
  cancelledText: string
}

/** Keeps a question in the store, and makes its message. */
export const createConfirm = async (
  context: InteractionContext,
  route: Route,
  question: InteractionMessageOptions,
  options: ConfirmOptions,
): Promise<InteractionMessageOptions> => {
  if (!route.onConfirm) {
    throw new Error(
      `ctx.confirm() needs to know what to do next. Add .onConfirm(async (ctx) => { … }) to the ${route.name} definition.`,
    )
  }
  const { data, guild_id } = context.interaction
  if (data && "custom_id" in data && data.custom_id.startsWith(reservedPrefix)) {
    throw new Error("ctx.confirm() cannot ask again inside onConfirm(). Ask everything at once.")
  }
  const session: ConfirmSession = {
    route: route.name,
    input: { data, ...(guild_id !== undefined && { guild_id }) },
    cancelledText: options.cancelledText ?? userTexts.cancelled,
  }
  const target = { type: "confirm", sessionId: createSessionId(), userId: context.user.id } as const
  const message = {
    ...question,
    ...(options.ephemeral !== undefined && { ephemeral: options.ephemeral }),
    components: [
      ...(question.components ?? []),
      actionRow(
        button({
          customId: toCustomId({ ...target, action: "yes" }),
          label: options.confirmLabel ?? "Confirm",
          style: options.danger ? "danger" : "success",
        }),
        button({
          customId: toCustomId({ ...target, action: "no" }),
          label: options.cancelLabel ?? "Cancel",
        }),
      ),
    ],
  }
  const ttl = parseDuration(options.timeout ?? "15m")
  await context.store.set(toSessionKey(target), session, { ttl })
  return message
}
