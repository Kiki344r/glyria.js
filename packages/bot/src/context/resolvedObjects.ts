import type { AnyChannel, ChannelData, GlyriaClient } from "@glyria/core"
import { Attachment, createChannel, Member, Message, Role, User } from "@glyria/core"
import type { APIInteractionDataResolved, APIMessage, Snowflake } from "discord-api-types/v10"

/** Objects sent by Discord with an interaction, by kind and ID. */
export interface ResolvedData extends APIInteractionDataResolved {
  messages?: Record<Snowflake, APIMessage>
}

/** Reads the objects chosen by the user, without asking Discord for them. */
export class ResolvedObjects {
  readonly #client: GlyriaClient
  readonly #guildId: Snowflake | undefined
  readonly #data: ResolvedData

  constructor(
    client: GlyriaClient,
    guildId: Snowflake | undefined,
    data: ResolvedData | undefined = {},
  ) {
    this.#client = client
    this.#guildId = guildId
    this.#data = data
  }

  user(id: Snowflake): User {
    return new User(this.#client, this.#find("users", id))
  }

  /** `undefined` when the user is not in the guild. */
  member(id: Snowflake): Member | undefined {
    const member = this.#data.members?.[id]
    if (!member || this.#guildId === undefined) return undefined
    return new Member(this.#client, this.#guildId, { ...member, user: this.#find("users", id) })
  }

  role(id: Snowflake): Role {
    return new Role(this.#client, this.#guildId ?? "", this.#find("roles", id))
  }

  mentionable(id: Snowflake): User | Role {
    return this.#data.roles?.[id] ? this.role(id) : this.user(id)
  }

  channel(id: Snowflake): AnyChannel {
    const channel: ChannelData = this.#find("channels", id)
    // Discord leaves some fields out, which channels already expect.
    return createChannel(this.#client, channel as never, this.#guildId)
  }

  attachment(id: Snowflake): Attachment {
    return new Attachment(this.#find("attachments", id))
  }

  message(id: Snowflake): Message {
    const message = this.#find("messages", id)
    return new Message(
      this.#client,
      this.#guildId === undefined ? message : { guild_id: this.#guildId, ...message },
    )
  }

  #find<Kind extends keyof ResolvedData>(
    kind: Kind,
    id: Snowflake,
  ): NonNullable<ResolvedData[Kind]>[Snowflake] {
    const found = (this.#data[kind] as Record<Snowflake, unknown> | undefined)?.[id]
    if (found) return found as NonNullable<ResolvedData[Kind]>[Snowflake]
    throw new Error(`Discord did not send the data of ${id} in the ${kind} of the interaction.`)
  }
}
