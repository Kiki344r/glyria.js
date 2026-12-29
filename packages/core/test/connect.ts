import type { ClientOptions } from "@glyria/core"
import { GlyriaClient } from "@glyria/core"
import type { FakeGatewayOptions } from "@glyria/testing"
import { FakeGateway, FakeRest } from "@glyria/testing"

export interface TestBot {
  client: GlyriaClient
  gateway: FakeGateway
  rest: FakeRest
}

/** Creates a bot that is not connected yet. */
export const createBot = (
  options: Partial<ClientOptions> = {},
  gatewayOptions: FakeGatewayOptions = {},
): TestBot => {
  const gateway = new FakeGateway(gatewayOptions)
  const rest = new FakeRest()
  const client = new GlyriaClient({
    token: "token",
    intents: ["Guilds", "GuildMembers", "GuildMessages", "GuildMessageReactions"],
    gateway,
    rest,
    ...options,
  })
  return { client, gateway, rest }
}

/** Creates a bot, and connects it. */
export const connectBot = async (
  options?: Partial<ClientOptions>,
  gatewayOptions?: FakeGatewayOptions,
): Promise<TestBot> => {
  const bot = createBot(options, gatewayOptions)
  await bot.client.login()
  return bot
}
