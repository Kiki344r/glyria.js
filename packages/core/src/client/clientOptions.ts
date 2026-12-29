import type { Cache } from "../cache/cache.js"
import type { Gateway } from "../gateway/gateway.js"
import type { Rest } from "../rest/rest.js"
import type { Store } from "../store/store.js"
import type { IntentName } from "./intents.js"
import type { PresenceOptions } from "./presence.js"

/** Options of {@link GlyriaClient}. */
export interface ClientOptions {
  /** Groups of events the bot wants to receive. An empty list is enough to handle commands. */
  intents: readonly IntentName[]
  /** Connection that receives the events. */
  gateway: Gateway
  /** What calls the Discord API. */
  rest: Rest
  /** Bot token. Reads `TOKEN` from the environment when omitted. */
  token?: string
  /** Keeps guilds, channels, members… No cache when omitted. */
  cache?: Cache
  /** Keeps the state of the bot, such as cooldowns. In memory when omitted. */
  store?: Store
  /** Status and activity shown as soon as the bot is online. */
  presence?: PresenceOptions
}
