import type { ClientEventName, ClientEvents, GlyriaClient } from "@glyria/core"

/** What the handler of an event receives: the content of the event, and the client. */
export type EventPayload<Name extends ClientEventName> = ClientEvents[Name] & {
  readonly client: GlyriaClient
}

/**
 * Listens to an event. Each file of `src/events/` exports one. Several files can listen to the same
 * event.
 * @typeParam Name - Name given to `setName()`
 * @example
 * import { GlyriaEvent } from "@glyria/bot"
 *
 * export default new GlyriaEvent().setName("guildMemberAdd").execute(async ({ member }) => {
 *   await member.send("Welcome!")
 * })
 */
export class GlyriaEvent<Name extends ClientEventName = never> {
  readonly kind = "event"
  #name: ClientEventName | undefined
  #once = false
  #handler: ((event: never) => unknown) | undefined

  /** Name given to `setName()`. */
  get name(): string {
    return this.#name ?? ""
  }

  /** Whether it stops after the first event. */
  get once(): boolean {
    return this.#once
  }

  /**
   * Chooses the event. Some need an intent in `glyria.config.ts`: Glyria says which one is missing.
   * @param name - Such as `messageCreate` or `ready`
   */
  setName<const NewName extends ClientEventName>(name: NewName): GlyriaEvent<NewName> {
    this.#name = name
    return this as unknown as GlyriaEvent<NewName>
  }

  /** Stops listening after the first event since the bot started. */
  setOnce(once: boolean = true): this {
    this.#once = once
    return this
  }

  /**
   * Sets the function called at each event.
   * @param handler - Receives the content of the event, and the `client`
   */
  execute(handler: (event: EventPayload<Name>) => unknown): this {
    this.#handler = handler
    return this
  }

  /**
   * Function to call at each event.
   * @internal
   * @throws When the definition is not complete
   */
  toListener(client: GlyriaClient): (event: object) => unknown {
    const handler = this.#handler
    if (!this.#name) throw new TypeError('An event has no name. Add .setName("messageCreate").')
    if (!handler) {
      throw new TypeError(
        `The event "${this.#name}" does nothing. Add .execute(async (event) => { … }) to it.`,
      )
    }
    return (event) => handler({ ...event, client } as never)
  }
}
