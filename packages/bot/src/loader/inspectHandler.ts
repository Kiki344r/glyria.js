import { displayName } from "../cli/deploy/diffCommands.js"
import type { GlyriaHandler } from "../runtime/handler.js"

/** What only one file can define. */
export interface Identity {
  /** The same for two handlers that could not be told apart. */
  key: string
  /** The handler, inside a sentence. */
  label: string
}

/**
 * Checks that a definition is complete, while its file is still known.
 * @returns `undefined` for an event, since several files can listen to the same one
 * @throws When something is missing, or when Discord would refuse the command
 */
export const inspectHandler = (handler: GlyriaHandler): Identity | undefined => {
  switch (handler.kind) {
    case "command": {
      const label = `the command ${displayName(handler.toJSON())}`
      handler.toRoutes()
      return { key: label, label }
    }
    case "component": {
      const { name, type, pattern } = handler.toRoute()
      return { key: `${type} ${pattern.shape}`, label: `the component \`${name}\`` }
    }
    case "event":
      // The client is only used once the event arrives.
      handler.toListener(undefined as never)
      return undefined
  }
}
