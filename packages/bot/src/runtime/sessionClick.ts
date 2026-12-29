import type { APIInteraction, APIMessageComponentInteraction } from "discord-api-types/v10"
import type { ReplyContext } from "../context/replyContext.js"
import { Refusal } from "../context/refusal.js"
import type { ContextInit, Route } from "../context/route.js"
import type { ConfirmSession } from "../context/sessions/confirm.js"
import { createConfirmContext } from "../context/sessions/confirmContext.js"
import type { PagesSession } from "../context/sessions/paginate.js"
import { showPage } from "../context/sessions/paginate.js"
import type { SessionButton } from "../context/sessions/sessionId.js"
import { disableButtons, parseCustomId, toSessionKey } from "../context/sessions/sessionId.js"
import { userTexts } from "../context/userTexts.js"
import type { NoticeContext } from "./noticeContext.js"

/** What to do after the user accepted `ctx.confirm()`. */
export interface Confirmed {
  route: Route
  context: ReplyContext
}

const turnPage = async (context: NoticeContext, button: SessionButton): Promise<void> => {
  const pages = await context.store.get<PagesSession>(toSessionKey(button))
  const page = pages && showPage(pages, button)
  if (page) {
    await context.update(page)
    return
  }
  const { message } = context.interaction as APIInteraction as APIMessageComponentInteraction
  await context.update({ components: (message.components ?? []).map(disableButtons) })
  throw new Refusal(userTexts.expired)
}

/**
 * Handles a click on a button made by `ctx.confirm()` or `ctx.paginate()`.
 * @param notice - Context to respond with before the handler is known
 * @returns What to run when the user accepted
 * @throws A `Refusal` when the click cannot be accepted
 */
export const handleSessionClick = async (
  init: ContextInit,
  notice: NoticeContext,
  customId: string,
  routes: ReadonlyMap<string, Route>,
): Promise<Confirmed | undefined> => {
  const button = parseCustomId(customId)
  const { client, interaction } = init
  const { member, user } = interaction as APIMessageComponentInteraction
  if (button.userId !== (member?.user ?? user)?.id) {
    throw new Refusal(userTexts.otherUser(button.userId))
  }
  if (button.type === "page") {
    await turnPage(notice, button)
    return undefined
  }
  // Only one click gets the session: a double click cannot run the handler twice.
  const session = await client.store.take<ConfirmSession>(toSessionKey(button))
  if (!session) throw new Refusal(userTexts.expired)
  if (button.action !== "yes") {
    await createConfirmContext(init, {}).info(session.cancelledText)
    return undefined
  }
  const route = routes.get(session.route)
  if (!route?.onConfirm) {
    throw new Error(
      `${session.route} asked for a confirmation, but it has no onConfirm() anymore. It was probably renamed or removed since.`,
    )
  }
  return {
    route,
    context: createConfirmContext({ ...init, route }, route.read(client, session.input)),
  }
}
