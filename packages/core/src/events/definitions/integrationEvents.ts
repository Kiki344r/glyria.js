import type {
  APIGuildIntegration,
  GatewayInviteCreateDispatchData,
  Snowflake,
} from "discord-api-types/v10"
import { parseDate } from "../../structures/structure.js"
import { User } from "../../structures/user.js"
import type { ChannelEventBase, EventBase, EventDefinitions } from "../dispatchTypes.js"

/** An integration of a guild changed. */
export interface IntegrationPayload extends EventBase {
  readonly guildId: Snowflake
  /** Integration as sent by Discord. */
  readonly integration: APIGuildIntegration
}

/** Events about integrations, webhooks and invites. */
export interface IntegrationEvents {
  /** The integrations of a guild changed. */
  guildIntegrationsUpdate: EventBase & { readonly guildId: Snowflake }
  /** An integration was added to a guild. */
  integrationCreate: IntegrationPayload
  /** An integration changed. */
  integrationUpdate: IntegrationPayload
  /** An integration was removed from a guild. */
  integrationDelete: EventBase & {
    readonly guildId: Snowflake
    readonly integrationId: Snowflake
    /** Application of the integration, when it is a bot. */
    readonly applicationId: Snowflake | undefined
  }
  /** A webhook of a channel was created, changed or deleted. */
  webhooksUpdate: EventBase & { readonly guildId: Snowflake; readonly channelId: Snowflake }
  /** An invite was created. Needs the `ManageChannels` permission. */
  inviteCreate: ChannelEventBase & {
    readonly code: string
    /** Link to share. */
    readonly url: string
    /** User who created the invite. */
    readonly inviter: User | undefined
    /** `undefined` when the invite never expires. */
    readonly expiresAt: Date | undefined
    /** Number of times the invite can be used. `0` when there is no limit. */
    readonly maxUses: number
    /** Invite as sent by Discord. */
    readonly invite: GatewayInviteCreateDispatchData
  }
  /** An invite was deleted. Needs the `ManageChannels` permission. */
  inviteDelete: ChannelEventBase & { readonly code: string }
}

const buildIntegration = ({
  guild_id: guildId,
  ...integration
}: APIGuildIntegration & { guild_id: Snowflake }) => ({ guildId, integration })

export const integrationEvents: EventDefinitions<
  | "GUILD_INTEGRATIONS_UPDATE"
  | "INTEGRATION_CREATE"
  | "INTEGRATION_UPDATE"
  | "INTEGRATION_DELETE"
  | "WEBHOOKS_UPDATE"
  | "INVITE_CREATE"
  | "INVITE_DELETE"
> = {
  GUILD_INTEGRATIONS_UPDATE: {
    intents: ["GuildIntegrations"],
    build: ({ guild_id: guildId }) => ({ guildId }),
  },
  INTEGRATION_CREATE: { intents: ["GuildIntegrations"], build: buildIntegration },
  INTEGRATION_UPDATE: { intents: ["GuildIntegrations"], build: buildIntegration },
  INTEGRATION_DELETE: {
    intents: ["GuildIntegrations"],
    build: (data) => ({
      guildId: data.guild_id,
      integrationId: data.id,
      applicationId: data.application_id,
    }),
  },
  WEBHOOKS_UPDATE: {
    intents: ["GuildWebhooks"],
    build: (data) => ({ guildId: data.guild_id, channelId: data.channel_id }),
  },
  INVITE_CREATE: {
    intents: ["GuildInvites"],
    build: (invite, { client }) => ({
      code: invite.code,
      url: `https://discord.gg/${invite.code}`,
      channelId: invite.channel_id,
      guildId: invite.guild_id,
      inviter: invite.inviter && new User(client, invite.inviter),
      expiresAt: parseDate(invite.expires_at),
      maxUses: invite.max_uses,
      invite,
    }),
  },
  INVITE_DELETE: {
    intents: ["GuildInvites"],
    build: (data) => ({ code: data.code, channelId: data.channel_id, guildId: data.guild_id }),
  },
}
