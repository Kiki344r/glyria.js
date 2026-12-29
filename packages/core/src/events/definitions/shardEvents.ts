import type {
  APIInteraction,
  GatewayApplicationCommandPermissionsUpdateDispatchData,
  Snowflake,
} from "discord-api-types/v10"
import { User } from "../../structures/user.js"
import type { EventBase, EventDefinitions } from "../dispatchTypes.js"

/** Events about the bot itself. */
export interface ShardEvents {
  /**
   * A shard opened a new session with Discord. It is **not** sent when the bot restarts and finds
   * its session still open: use `ready` to run something each time the bot starts.
   */
  shardReady: EventBase & {
    readonly user: User
    /** Guilds of the shard. Each one is then sent by `guildCreate`, with `joined: false`. */
    readonly guildIds: readonly Snowflake[]
  }
  /** A shard lost its connection for a moment, and received every event it missed. */
  shardResumed: EventBase
  /** Discord refused a command sent too often, such as a request for every member of a guild. */
  rateLimited: EventBase & {
    /** Number of the refused command. */
    readonly opcode: number
    /** Milliseconds to wait before sending it again. */
    readonly retryAfter: number
    /** Guild whose members were requested. */
    readonly guildId: Snowflake | undefined
  }
  /** Properties of the bot account changed. */
  userUpdate: EventBase & {
    readonly user: User
    /** User before the change, when a cache had it. */
    readonly previous: User | undefined
  }
  /**
   * Someone used a command, a button, a menu or a form. The first response must be sent within 3
   * seconds. This event does not wait for a slow cache, unlike the others.
   */
  interactionCreate: EventBase & {
    /** Interaction as sent by Discord. Respond with {@link InteractionResponder}. */
    readonly interaction: APIInteraction
  }
  /** The permissions of a command changed in a guild. */
  applicationCommandPermissionsUpdate: EventBase & {
    readonly guildId: Snowflake
    /** ID of the command, or of the application when the change applies to all its commands. */
    readonly commandId: Snowflake
    readonly permissions: GatewayApplicationCommandPermissionsUpdateDispatchData["permissions"]
  }
}

export const shardEvents: EventDefinitions<
  | "READY"
  | "RESUMED"
  | "RATE_LIMITED"
  | "USER_UPDATE"
  | "INTERACTION_CREATE"
  | "APPLICATION_COMMAND_PERMISSIONS_UPDATE"
> = {
  READY: {
    intents: [],
    build: ({ user, guilds }, { client }) => ({
      user: new User(client, user),
      guildIds: guilds.map(({ id }) => id),
    }),
  },
  RESUMED: { intents: [], build: () => ({}) },
  RATE_LIMITED: {
    intents: [],
    build: ({ opcode, retry_after: seconds, meta }) => ({
      opcode,
      retryAfter: seconds * 1000,
      guildId: meta?.guild_id,
    }),
  },
  USER_UPDATE: {
    intents: [],
    build: (user, { client, previous }) => ({
      user: new User(client, user),
      previous: previous && new User(client, previous),
    }),
  },
  INTERACTION_CREATE: { intents: [], build: (interaction) => ({ interaction }) },
  APPLICATION_COMMAND_PERMISSIONS_UPDATE: {
    intents: [],
    build: (data) => ({
      guildId: data.guild_id,
      commandId: data.id,
      permissions: data.permissions,
    }),
  },
}
