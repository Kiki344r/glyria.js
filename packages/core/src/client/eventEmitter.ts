/** Function called when an event is sent. A returned promise is not awaited by other listeners. */
export type EventListener<Payload> = (event: Payload) => unknown

interface Registration {
  // The payload type is checked by the methods below, a Map cannot link it to its key.
  listener: EventListener<never>
  once: boolean
}

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as PromiseLike<unknown> | undefined | null)?.then === "function"

/** Keeps the listeners of typed events. */
export class EventEmitter<Events extends object> {
  readonly #registrations = new Map<keyof Events, readonly Registration[]>()

  /** @param onError - Receives what a listener throws, now or in its promise */
  constructor(readonly onError: (error: unknown, name: keyof Events, event: unknown) => void) {}

  add<Name extends keyof Events>(
    name: Name,
    listener: EventListener<Events[Name]>,
    once: boolean,
  ): void {
    // Lists are replaced, never changed: a listener can add or remove others while it runs.
    this.#registrations.set(name, [...this.#get(name), { listener, once }])
  }

  remove<Name extends keyof Events>(name: Name, listener: EventListener<Events[Name]>): void {
    const kept = this.#get(name).filter((registration) => registration.listener !== listener)
    if (kept.length > 0) this.#registrations.set(name, kept)
    else this.#registrations.delete(name)
  }

  has(name: keyof Events): boolean {
    return this.#registrations.has(name)
  }

  /** Names with at least one listener. */
  names(): (keyof Events)[] {
    return [...this.#registrations.keys()]
  }

  /** Calls every listener without waiting for their promises. */
  emit<Name extends keyof Events>(name: Name, event: Events[Name]): void {
    for (const { listener, once } of this.#get(name)) {
      if (once) this.remove(name, listener as EventListener<Events[Name]>)
      try {
        const result = (listener as EventListener<Events[Name]>)(event)
        if (isThenable(result)) {
          Promise.resolve(result).catch((error: unknown) => this.onError(error, name, event))
        }
      } catch (error) {
        this.onError(error, name, event)
      }
    }
  }

  #get(name: keyof Events): readonly Registration[] {
    return this.#registrations.get(name) ?? []
  }
}
