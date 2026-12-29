import type { ClientEventName } from "./clientEvents.js"
import { autoModerationEvents } from "./definitions/autoModerationEvents.js"
import { channelEvents } from "./definitions/channelEvents.js"
import { communityEvents } from "./definitions/communityEvents.js"
import { guildEvents } from "./definitions/guildEvents.js"
import { integrationEvents } from "./definitions/integrationEvents.js"
import { memberEvents } from "./definitions/memberEvents.js"
import { messageEvents } from "./definitions/messageEvents.js"
import { monetizationEvents } from "./definitions/monetizationEvents.js"
import { shardEvents } from "./definitions/shardEvents.js"
import { threadEvents } from "./definitions/threadEvents.js"
import { voiceEvents } from "./definitions/voiceEvents.js"
import type { DispatchName, EventDefinitions, RenamedEvents } from "./dispatchTypes.js"

/** Its type makes the build fail when an event of `discord-api-types` is missing. */
const definitions: EventDefinitions = {
  ...shardEvents,
  ...guildEvents,
  ...communityEvents,
  ...memberEvents,
  ...autoModerationEvents,
  ...channelEvents,
  ...threadEvents,
  ...messageEvents,
  ...voiceEvents,
  ...integrationEvents,
  ...monetizationEvents,
}

const renamed: RenamedEvents = { READY: "shardReady", RESUMED: "shardResumed" }

/** Converts `MESSAGE_CREATE` to `messageCreate`. */
const toEventName = (name: DispatchName): ClientEventName =>
  name in renamed
    ? renamed[name as keyof RenamedEvents]
    : (name
        .toLowerCase()
        .replace(/_(\w)/g, (_match, letter: string) => letter.toUpperCase()) as ClientEventName)

/** An event found by its name, when TypeScript no longer knows the type of its data. */
export interface KnownEvent {
  readonly dispatch: DispatchName
  readonly name: ClientEventName
  readonly intents: EventDefinitions["READY"]["intents"]
  build(data: never, context: never): object
}

const events: KnownEvent[] = (Object.keys(definitions) as DispatchName[]).map((dispatch) => ({
  dispatch,
  name: toEventName(dispatch),
  intents: definitions[dispatch].intents,
  build: definitions[dispatch].build as KnownEvent["build"],
}))

/** Events Glyria knows, by the name Discord uses. */
export const eventsByDispatch: ReadonlyMap<string, KnownEvent> = new Map(
  events.map((event) => [event.dispatch, event]),
)

/** Events Glyria knows, by the name listeners use. */
export const eventsByName: ReadonlyMap<string, KnownEvent> = new Map(
  events.map((event) => [event.name, event]),
)
