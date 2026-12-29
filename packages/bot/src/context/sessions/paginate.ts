import type {
  EditMessageOptions,
  InteractionMessageOptions,
  MessageContentOptions,
} from "@glyria/core"
import { actionRow } from "../../messages/components/actionRow.js"
import { button } from "../../messages/components/button.js"
import type { Duration } from "../duration.js"
import { parseDuration } from "../duration.js"
import type { InteractionContext } from "../interactionContext.js"
import type { SessionButton } from "./sessionId.js"
import { createSessionId, toCustomId, toSessionKey } from "./sessionId.js"

/** Options of `ctx.paginate()`. */
export interface PaginateOptions {
  /** Only show the pages to the user. Defaults to `false`. */
  ephemeral?: boolean
  /** Time during which the buttons work. Defaults to 1 hour. */
  timeout?: Duration
}

/** Pages kept in the store, already in the format of Discord. */
export type PagesSession = readonly MessageContentOptions[]

type Target = Pick<SessionButton, "type" | "sessionId" | "userId">

/** One page, with its buttons. The buttons contain the page they lead to: clicking twice is safe. */
const toPage = (
  pages: PagesSession,
  index: number,
  target: Target,
): MessageContentOptions | undefined => {
  const page = pages[index]
  if (!page) return undefined
  const customId = (action: string) => toCustomId({ ...target, action })
  const navigation = actionRow(
    button({ customId: customId(`${index - 1}`), label: "◀", disabled: index === 0 }),
    button({
      customId: customId("position"),
      label: `${index + 1} / ${pages.length}`,
      disabled: true,
    }),
    button({
      customId: customId(`${index + 1}`),
      label: "▶",
      disabled: index === pages.length - 1,
    }),
  )
  return { ...page, components: [...(page.components ?? []), navigation] }
}

/** Keeps pages in the store, and makes the message of the first one. */
export const createPages = async (
  context: InteractionContext,
  pages: PagesSession,
  options: PaginateOptions,
): Promise<InteractionMessageOptions> => {
  const [first] = pages
  if (!first) {
    throw new TypeError(
      "ctx.paginate() needs at least one page. Reply with a message when there is nothing to show.",
    )
  }
  const withFiles = pages.findIndex((page) => "files" in page)
  if (withFiles !== -1) {
    throw new TypeError(`Page ${withFiles + 1} has files, which cannot be kept. Use links instead.`)
  }
  const ephemeral = options.ephemeral !== undefined && { ephemeral: options.ephemeral }
  if (pages.length === 1) return { ...first, ...ephemeral }

  const target = { type: "page", sessionId: createSessionId(), userId: context.user.id } as const
  const message = toPage(pages, 0, target)
  const ttl = parseDuration(options.timeout ?? "1h")
  await context.store.set(toSessionKey(target), pages, { ttl })
  return { ...message, ...ephemeral }
}

/** Changes that show another page. */
export const showPage = (
  pages: PagesSession,
  { action, ...target }: SessionButton,
): EditMessageOptions | undefined => {
  const page = toPage(pages, Number(action), target)
  return page && { content: null, embeds: [], ...page }
}
