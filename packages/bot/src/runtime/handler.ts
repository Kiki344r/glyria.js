import type { ClientEventName, GlyriaClient } from "@glyria/core"
import type {
  ApplicationCommandType,
  RESTPostAPIApplicationCommandsJSONBody,
} from "discord-api-types/v10"
import type { ComponentRoute } from "../components/glyriaComponent.js"
import type { Route } from "../context/route.js"

/** A command of any type, whatever its options are. */
export interface AnyCommand {
  readonly kind: "command"
  readonly type: ApplicationCommandType
  readonly name: string
  toJSON(): RESTPostAPIApplicationCommandsJSONBody
  /** @internal */
  toRoutes(): Route[]
}

/** An event listener, whatever its event is. */
export interface AnyEvent {
  readonly kind: "event"
  readonly name: string
  readonly once: boolean
  /** @internal */
  toListener(client: GlyriaClient): (event: object) => unknown
}

/** A component of any type, whatever its values are. */
export interface AnyComponent {
  readonly kind: "component"
  readonly name: string
  /** @internal */
  toRoute(): ComponentRoute
}

/** What a file of `src/commands/`, `src/events/` or `src/components/` exports. */
export type GlyriaHandler = AnyCommand | AnyEvent | AnyComponent

/** Name of the event of a listener, checked when it was defined. */
export const eventNameOf = (event: AnyEvent): ClientEventName => event.name as ClientEventName
