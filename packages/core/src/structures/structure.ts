import type { Snowflake } from "discord-api-types/v10"
import type { GlyriaClient } from "../client/glyriaClient.js"

/** Milliseconds between 1970 and the first second of 2015, where Discord IDs start. */
const discordEpoch = 1_420_070_400_000

/** Reads the date hidden in a Discord ID. */
export const dateFromId = (id: Snowflake): Date =>
  new Date(Number(BigInt(id) >> 22n) + discordEpoch)

/** Reads an optional date sent by Discord. */
export const parseDate = (value: string | null | undefined): Date | undefined =>
  value ? new Date(value) : undefined

/** Something that has a Discord ID. */
export abstract class Structure {
  // Private, so that printing a structure does not print the whole client.
  readonly #client: GlyriaClient

  constructor(client: GlyriaClient) {
    this.#client = client
  }

  /** Discord ID. */
  abstract get id(): Snowflake

  /** Client that created the object. */
  get client(): GlyriaClient {
    return this.#client
  }

  /** When the object was created on Discord, read from its ID. */
  get createdAt(): Date {
    return dateFromId(this.id)
  }
}
