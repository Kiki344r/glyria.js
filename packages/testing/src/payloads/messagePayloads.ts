import type {
  APIChatInputApplicationCommandInteraction,
  APIMessage,
  APIMessageComponentButtonInteraction,
  GatewayMessageCreateDispatchData,
} from "discord-api-types/v10"
import {
  ApplicationCommandType,
  ComponentType,
  InteractionType,
  Locale,
  MessageType,
} from "discord-api-types/v10"
import { fakeIds } from "./fakeIds.js"
import { fakeMember, fakeTextChannel, fakeUser } from "./guildPayloads.js"

/**
 * A message, as the API returns it.
 * @param changes - Fields to replace
 */
export const fakeMessage = (changes: Partial<APIMessage> = {}): APIMessage => ({
  id: fakeIds.message,
  channel_id: fakeIds.channel,
  type: MessageType.Default,
  author: fakeUser(),
  content: "Hello",
  timestamp: "2024-01-01T00:00:00.000Z",
  edited_timestamp: null,
  tts: false,
  mention_everyone: false,
  mentions: [],
  mention_roles: [],
  attachments: [],
  embeds: [],
  pinned: false,
  flags: 0,
  components: [],
  ...changes,
})

/**
 * A message of a guild, with its author as a member, as in `MESSAGE_CREATE`.
 * @param changes - Fields to replace
 */
export const fakeGuildMessage = (
  changes: Partial<GatewayMessageCreateDispatchData> = {},
): GatewayMessageCreateDispatchData =>
  ({
    ...fakeMessage(),
    guild_id: fakeIds.guild,
    member: { ...fakeMember(), user: undefined },
    ...changes,
  }) as GatewayMessageCreateDispatchData

let interactions = 0n

/** Fields every interaction of a guild has. Each has its own ID, because a bot ignores repeats. */
const interactionBase = () => ({
  id: String(BigInt(fakeIds.interaction) + interactions++),
  application_id: fakeIds.bot,
  token: "interaction-token",
  version: 1 as const,
  guild_id: fakeIds.guild,
  guild: { id: fakeIds.guild, features: [], locale: Locale.EnglishUS },
  guild_locale: Locale.EnglishUS,
  locale: Locale.EnglishUS,
  channel_id: fakeIds.channel,
  channel: fakeTextChannel(),
  member: { ...fakeMember(), permissions: "0" },
  app_permissions: "0",
  attachment_size_limit: 10_485_760,
  authorizing_integration_owners: { 0: fakeIds.guild },
  context: 0,
  entitlements: [],
})

/**
 * A command used in a guild, as in `INTERACTION_CREATE`.
 * @param name - Name of the command
 * @param changes - Fields to replace. Options of the command go in `data`
 * @example
 * await gateway.emit("INTERACTION_CREATE", fakeCommandInteraction("ping"))
 */
export const fakeCommandInteraction = (
  name: string,
  changes: Partial<APIChatInputApplicationCommandInteraction> = {},
): APIChatInputApplicationCommandInteraction =>
  ({
    ...interactionBase(),
    type: InteractionType.ApplicationCommand,
    data: { id: fakeIds.interaction, name, type: ApplicationCommandType.ChatInput },
    ...changes,
  }) as APIChatInputApplicationCommandInteraction

/**
 * A click on a button in a guild, as in `INTERACTION_CREATE`.
 * @param customId - `custom_id` of the button
 * @param changes - Fields to replace
 */
export const fakeButtonInteraction = (
  customId: string,
  changes: Partial<APIMessageComponentButtonInteraction> = {},
): APIMessageComponentButtonInteraction =>
  ({
    ...interactionBase(),
    type: InteractionType.MessageComponent,
    message: fakeMessage({ author: fakeUser({ id: fakeIds.bot, bot: true }) }),
    data: { custom_id: customId, component_type: ComponentType.Button },
    ...changes,
  }) as APIMessageComponentButtonInteraction
