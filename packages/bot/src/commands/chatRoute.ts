import type { Guards } from "../context/guards/guards.js"
import type { GuardScope, Route, RouteHandler } from "../context/route.js"
import { CommandContext } from "./commandContexts.js"
import type { CommandOption } from "./options/commandOption.js"
import { readOptions } from "./options/readOptions.js"

/** What makes a slash command or a subcommand work. */
export interface ChatRouteOptions {
  /** Full name, such as `/role add`. */
  name: string
  /** Restrictions of the command that contains it. */
  scopes: readonly GuardScope[]
  guards: Guards
  options: readonly CommandOption[]
  execute: RouteHandler | undefined
  onConfirm: RouteHandler | undefined
}

/** Creates the route of a slash command or a subcommand. */
export const createChatRoute = (options: ChatRouteOptions): Route => {
  const { name, execute, onConfirm } = options
  const definitions = options.options.map(({ data }) => data)
  return {
    name,
    scopes: [...options.scopes, { name, guards: options.guards }],
    read: (client, interaction) => ({
      options: readOptions(client, interaction, name, definitions),
    }),
    createContext: (init, input) => new CommandContext(init, input),
    execute: requireHandler(name, execute),
    onConfirm,
    autocomplete: new Map(
      options.options.flatMap(({ data, autocomplete }) =>
        autocomplete ? [[data.name, autocomplete] as const] : [],
      ),
    ),
  }
}

/** @throws When a definition has no handler */
export const requireHandler = (name: string, handler: RouteHandler | undefined): RouteHandler => {
  if (handler) return handler
  throw new TypeError(`${name} does nothing. Add .execute(async (ctx) => { … }) to it.`)
}
