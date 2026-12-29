import type { APIDMChannel, APIUser, Snowflake } from "discord-api-types/v10"
import type { MessageOptions } from "../messages/messageOptions.js"
import { path } from "../rest/path.js"
import { DMChannel } from "../structures/channels/dmChannel.js"
import type { Message } from "../structures/message.js"
import { User } from "../structures/user.js"
import { CacheView } from "./cacheView.js"
import { Manager } from "./manager.js"

/** Reads users, and sends them direct messages. */
export class UserManager extends Manager<User> {
  /** Users already in the cache, as they were in the last event that contained them. */
  get cache(): CacheView<User> {
    return new CacheView({
      cache: this.client.cache,
      kind: "user",
      create: (data) => new User(this.client, data),
    })
  }

  async fetch(id: Snowflake): Promise<User> {
    const data = await this.client.api.request<APIUser>({ method: "GET", path: path`/users/${id}` })
    return new User(this.client, data)
  }

  /** Opens the direct messages with a user. The user sees nothing until a message is sent. */
  async createDM(id: Snowflake): Promise<DMChannel> {
    const data = await this.client.api.request<APIDMChannel>({
      method: "POST",
      path: "/users/@me/channels",
      body: { recipient_id: id },
    })
    return new DMChannel(this.client, data)
  }

  /**
   * Sends a direct message.
   * @param id - ID of the user
   * @param message - Text, or a full set of options
   * @throws {@link RestError} with code `50007` when the user refuses direct messages
   */
  async send(id: Snowflake, message: string | MessageOptions): Promise<Message> {
    const channel = await this.createDM(id)
    return channel.send(message)
  }
}
