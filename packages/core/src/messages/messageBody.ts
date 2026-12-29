import type {
  APIMessageTopLevelComponent,
  RESTPatchAPIChannelMessageJSONBody,
  RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10"
import { ComponentType, MessageFlags } from "discord-api-types/v10"
import type { RestFile } from "../rest/rest.js"
import { toAllowedMentions } from "./allowedMentions.js"
import { toAttachments, toRestFiles } from "./messageFiles.js"
import { checkContent, checkEmbeds, checkMessageComponents } from "./messageLimits.js"
import type { EditMessageOptions, Encodable, MessageOptions } from "./messageOptions.js"

/** A message in the format of the Discord API. Spread it in a request. */
export interface MessageRequest<Body> {
  body: Body
  files?: RestFile[]
}

const encode = <Data extends object>(values: readonly Encodable<Data>[]): Data[] =>
  values.map((value) => ("toJSON" in value ? (value as { toJSON(): Data }).toJSON() : value))

/** Whether a component only works in a message made of components. */
const isLayout = (component: APIMessageTopLevelComponent): boolean =>
  component.type !== ComponentType.ActionRow ||
  component.components.some(({ type }) => type === ComponentType.OverflowMenu)

const refuseContent = (options: MessageOptions | EditMessageOptions): void => {
  const refused = (["content", "embeds", "poll", "stickers"] as const).filter((key) => {
    const value: unknown = key in options ? options[key as keyof typeof options] : undefined
    return Array.isArray(value) ? value.length > 0 : Boolean(value)
  })
  if (refused.length === 0) return
  throw new TypeError(
    `A message made of components cannot have ${refused.map((key) => `\`${key}\``).join(" or ")}. Put the text in a text display component instead.`,
  )
}

/**
 * Converts a new message to the format of the Discord API.
 * @param flags - Flags to add, such as `MessageFlags.Ephemeral` for the response to an interaction
 * @throws When the message is empty, mixes layout components with other content, or exceeds a limit
 * of Discord
 * @example
 * const request = await toMessageRequest({ content: "Hello" })
 * await client.api.request({ method: "POST", path: `/channels/${id}/messages`, ...request })
 */
export const toMessageRequest = async (
  message: string | MessageOptions,
  flags: number = 0,
): Promise<MessageRequest<RESTPostAPIChannelMessageJSONBody>> => {
  const options = typeof message === "string" ? { content: message } : message
  const { content, poll, tts, replyTo } = options
  const { embeds = [], components = [], files = [], stickers = [] } = options
  const hasContent = Boolean(content || poll) || embeds.length + files.length + stickers.length > 0
  if (!hasContent && components.length === 0) {
    throw new TypeError(
      "The message is empty. Give it a text, or set `content`, `embeds`, `components`, `files`, `poll` or `stickers`.",
    )
  }
  const rows = encode(components)
  const layout = rows.some(isLayout)
  if (options.silent) flags |= MessageFlags.SuppressNotifications
  if (options.suppressEmbeds) flags |= MessageFlags.SuppressEmbeds
  // Buttons alone, without any content, are only accepted in a message made of components.
  if (layout || !hasContent) flags |= MessageFlags.IsComponentsV2
  const isV2 = (flags & MessageFlags.IsComponentsV2) !== 0
  if (isV2) refuseContent(options)
  const encodedEmbeds = encode(embeds)
  checkContent(content)
  checkEmbeds(encodedEmbeds)
  checkMessageComponents(rows, isV2, !isV2)
  const body: RESTPostAPIChannelMessageJSONBody = {
    content: content || undefined,
    embeds: embeds.length > 0 ? encodedEmbeds : undefined,
    components: rows.length > 0 ? rows : undefined,
    sticker_ids: stickers.length > 0 ? ([...stickers] as [string]) : undefined,
    attachments: files.length > 0 ? toAttachments(files) : undefined,
    message_reference:
      replyTo === undefined ? undefined : { message_id: replyTo, fail_if_not_exists: false },
    allowed_mentions: toAllowedMentions(options.allowedMentions),
    flags: flags || undefined,
    poll,
    tts,
  }
  return files.length > 0 ? { body, files: await toRestFiles(files) } : { body }
}

/**
 * Converts the changes of a message to the format of the Discord API.
 * @param currentFlags - Flags of the message, kept when another flag changes
 * @throws When layout components are mixed with other content, or a limit of Discord is exceeded
 */
export const toEditMessageRequest = async (
  message: string | EditMessageOptions,
  currentFlags: number = 0,
): Promise<MessageRequest<RESTPatchAPIChannelMessageJSONBody>> => {
  const options = typeof message === "string" ? { content: message } : message
  const { content, embeds, components, files, suppressEmbeds } = options
  const rows = components && encode(components)
  const layout = rows?.some(isLayout) ?? false
  const isV2 = layout || (currentFlags & MessageFlags.IsComponentsV2) !== 0
  if (isV2) refuseContent(options)
  const encodedEmbeds = embeds && encode(embeds)
  checkContent(content)
  if (encodedEmbeds) checkEmbeds(encodedEmbeds)
  // The flags of the message may be unknown: only new text or embeds prove it is a classic one.
  if (rows) checkMessageComponents(rows, isV2, !isV2 && Boolean(content || embeds?.length))

  let flags = currentFlags
  if (layout) flags |= MessageFlags.IsComponentsV2
  if (suppressEmbeds === true) flags |= MessageFlags.SuppressEmbeds
  if (suppressEmbeds === false) flags &= ~MessageFlags.SuppressEmbeds

  const kept = options.keepAttachments?.map((id) => ({ id })) ?? []
  const attachments =
    files || options.keepAttachments ? [...toAttachments(files ?? []), ...kept] : undefined
  const changesText = content !== undefined || embeds !== undefined || rows !== undefined
  const body: RESTPatchAPIChannelMessageJSONBody = {
    // Switching to layout components fails unless the previous content is removed.
    content: layout ? null : content,
    embeds: layout ? [] : encodedEmbeds,
    components: rows,
    attachments,
    // Discord falls back to its own default, which notifies everyone, when this is missing.
    allowed_mentions: changesText ? toAllowedMentions(options.allowedMentions) : undefined,
    flags: layout || suppressEmbeds !== undefined ? flags : undefined,
  }
  return files && files.length > 0 ? { body, files: await toRestFiles(files) } : { body }
}
