import type { ErrorPayload, Gateway, Rest } from "@glyria/core"
import { GlyriaClient } from "@glyria/core"
import type { GlyriaConfig } from "../config/config.js"
import { toTheme } from "../context/theme.js"
import type { AnyCommand, AnyComponent, AnyEvent, GlyriaHandler } from "./handler.js"
import { eventNameOf } from "./handler.js"
import { HandlerError } from "./handlerError.js"
import { InteractionRouter } from "./interactionRouter.js"

/** Time given to the running handlers when the bot stops. */
const stopTimeout = 10_000

/** Options of {@link GlyriaBot}. */
export interface GlyriaBotOptions {
  /** Content of `glyria.config.ts`. */
  config: GlyriaConfig
  /** Commands, events and components of the bot. */
  handlers: readonly GlyriaHandler[]
  /** Connection that receives the events. */
  gateway: Gateway
  /** What calls the Discord API. */
  rest: Rest
  /** Bot token. Reads `TOKEN` from the environment when omitted. */
  token?: string
}

/** Options of {@link GlyriaBot.stop}. */
export interface StopOptions {
  /**
   * Stays connected to Discord, so that the bot can restart without missing events. Defaults to
   * `false`.
   */
  keepSession?: boolean
}

/**
 * Runs the commands, events and components of a bot. The `glyria` commands create it: use it
 * directly in tests.
 * @example
 * const bot = new GlyriaBot({ config: {}, handlers: [ping], gateway, rest, token: "token" })
 * await bot.start()
 */
export class GlyriaBot {
  /** Client of the bot. */
  readonly client: GlyriaClient
  /** Handlers that are not finished. */
  readonly #running = new Set<Promise<void>>()

  /** @throws When a command, an event, a component or the configuration is not valid */
  constructor(options: GlyriaBotOptions) {
    const { config, handlers, gateway, rest, token } = options
    this.client = new GlyriaClient({
      intents: config.intents ?? [],
      gateway,
      rest,
      ...(token !== undefined && { token }),
      ...(config.cache && { cache: config.cache }),
      ...(config.store && { store: config.store }),
      ...(config.presence && { presence: config.presence }),
    })
    const events = handlers.filter((handler): handler is AnyEvent => handler.kind === "event")
    const router = new InteractionRouter({
      client: this.client,
      theme: toTheme(config.theme),
      commands: handlers.filter((handler): handler is AnyCommand => handler.kind === "command"),
      components: handlers.filter(
        (handler): handler is AnyComponent => handler.kind === "component",
      ),
      readsInteractions: events.some(({ name }) => name === "interactionCreate"),
    })
    this.client.on("interactionCreate", ({ interaction, shardId }) =>
      this.#track(router.handle(interaction, shardId)),
    )
    for (const event of events) this.#listen(event)
    if (!events.some(({ name }) => name === "error")) this.client.on("error", printError)
  }

  /**
   * Connects the bot to Discord. Warns about each event whose intent is missing.
   * @throws When Discord refuses the bot
   */
  start(): Promise<void> {
    return this.client.login()
  }

  /** Stops receiving events, then waits up to 10 seconds for the running handlers. */
  async stop({ keepSession = false }: StopOptions = {}): Promise<void> {
    await (keepSession ? this.client.detach() : this.client.destroy())
    if (this.#running.size === 0) return
    let timer: NodeJS.Timeout | undefined
    const isLate = await Promise.race([
      Promise.allSettled(this.#running).then(() => false),
      new Promise<boolean>((resolve) => (timer = setTimeout(resolve, stopTimeout, true))),
    ])
    clearTimeout(timer)
    if (isLate) {
      console.warn(
        `${this.#running.size} handler(s) did not finish within ${stopTimeout / 1000} seconds, and were interrupted.`,
      )
    }
  }

  #listen(event: AnyEvent): void {
    const listener = event.toListener(this.client)
    const name = eventNameOf(event)
    this.client[event.once ? "once" : "on"](name, (payload) => this.#track(run(payload)))
    const run = async (payload: object): Promise<void> => {
      try {
        await listener(payload)
      } catch (error) {
        throw new HandlerError(`The event ${name}`, error)
      }
    }
  }

  /** Remembers a handler until it is finished. What it throws goes to the `error` event. */
  #track(handler: Promise<void>): Promise<void> {
    this.#running.add(handler)
    const forget = (): void => void this.#running.delete(handler)
    handler.then(forget, forget)
    return handler
  }
}

/** Shows the errors when the bot has no `error` event. */
const printError = ({ error, source, event }: ErrorPayload): void => {
  // The connection is lost for good: whoever started the bot handles it.
  if (source === "gateway") return
  if (error instanceof HandlerError) console.error(`${error.message}\n`, error.cause)
  else if (source === "listener") console.error(error)
  else console.error(`Glyria could not handle the event ${event} (${source}):`, error)
}
