import type { GatewayActivityUpdateData, GatewayPresenceUpdateData } from "discord-api-types/v10"
import { ActivityType, PresenceUpdateStatus } from "discord-api-types/v10"

const activityTypes = {
  playing: ActivityType.Playing,
  streaming: ActivityType.Streaming,
  listening: ActivityType.Listening,
  watching: ActivityType.Watching,
  custom: ActivityType.Custom,
  competing: ActivityType.Competing,
} as const

/** What the bot is doing, shown under its name. */
export interface ActivityOptions {
  /** Text shown after the type, or the whole text for `custom`. */
  name: string
  /** `custom` shows only the text. Defaults to `playing`. */
  type?: keyof typeof activityTypes
  /** Second line, shown when the profile is open. Not used by `custom`. */
  state?: string
  /** Twitch or YouTube link, for `streaming` only. */
  url?: string
}

/**
 * Status and activity of the bot.
 * @example
 * const presence: PresenceOptions = { status: "idle", activity: { type: "watching", name: "you" } }
 */
export interface PresenceOptions {
  /** Defaults to `online`. */
  status?: "online" | "idle" | "dnd" | "invisible"
  /** Nothing is shown when omitted. */
  activity?: ActivityOptions
}

const toActivity = ({ name, type, state, url }: ActivityOptions): GatewayActivityUpdateData => {
  // Discord ignores the name of a custom status and shows its state.
  if (type === "custom") return { name: "Custom Status", type: ActivityType.Custom, state: name }
  return {
    name,
    type: activityTypes[type ?? "playing"],
    ...(state !== undefined && { state }),
    ...(url !== undefined && { url }),
  }
}

/** Converts a presence to the format Discord expects. */
export const toPresenceData = (presence: PresenceOptions): GatewayPresenceUpdateData => ({
  status: (presence.status ?? "online") as PresenceUpdateStatus,
  activities: presence.activity ? [toActivity(presence.activity)] : [],
  since: null,
  afk: false,
})
