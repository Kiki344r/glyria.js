import { randomBytes } from "node:crypto"

/** Start of the custom IDs used by Glyria itself. */
export const reservedPrefix = "glyria/"

/** What a button of Glyria does. */
export interface SessionButton {
  type: "confirm" | "page"
  /** Key of the session in the store. */
  sessionId: string
  /** The only user who can click. */
  userId: string
  /** `yes` or `no` for a confirmation, the page to show for a list. */
  action: string
}

export const createSessionId = (): string => randomBytes(12).toString("base64url")

export const toSessionKey = ({ type, sessionId }: Pick<SessionButton, "type" | "sessionId">) =>
  `glyria:${type}:${sessionId}`

export const toCustomId = ({ type, sessionId, userId, action }: SessionButton): string =>
  `${reservedPrefix}${type}/${sessionId}/${userId}/${action}`

/** Reads a custom ID made by {@link toCustomId}. */
export const parseCustomId = (customId: string): SessionButton => {
  const [, type, sessionId = "", userId = "", action = ""] = customId.split("/")
  return { type: type as SessionButton["type"], sessionId, userId, action }
}

/** Greys out the buttons of Glyria in a message, and leaves the rest as is. */
export const disableButtons = <Component extends object>(component: Component): Component => {
  const copy = { ...component } as { custom_id?: string; disabled?: boolean; components?: object[] }
  if (copy.custom_id?.startsWith(reservedPrefix)) copy.disabled = true
  if (copy.components) copy.components = copy.components.map(disableButtons)
  return copy as Component
}
