import { setImmediate as nextTurn } from "node:timers/promises"
import type { Store } from "@glyria/core"
import { MemoryStore } from "@glyria/core"
import type { FakeGatewayOptions } from "@glyria/testing"
import { FakeGateway, FakeRest, fakeButtonInteraction, fakeMessage } from "@glyria/testing"
import type { APIMessage } from "discord-api-types/v10"
import type { GlyriaConfig } from "../src/config/config.js"
import { GlyriaBot } from "../src/runtime/glyriaBot.js"
import type { GlyriaHandler } from "../src/runtime/handler.js"

/** A response received by Discord, such as `reply` or `edit @original`. */
export interface Call {
  name: string
  data: Partial<APIMessage> & { choices?: unknown[]; title?: string; custom_id?: string }
}

export interface TestBot {
  bot: GlyriaBot
  gateway: FakeGateway
  rest: FakeRest
  store: Store
  calls: Call[]
  /** Sends an interaction with its own ID, and waits until the handlers are finished. */
  send(interaction: object): Promise<void>
  /** Sends an interaction without waiting for its handler. */
  start(interaction: object): Promise<void>
  /** Errors given to the `error` event. */
  errors: unknown[]
}

const callbacks: Record<number, string> = {
  4: "reply",
  5: "defer",
  6: "deferUpdate",
  7: "update",
  8: "autocomplete",
  9: "showModal",
  12: "launchActivity",
}

/** Everything fake answers at the next turn: after enough of them, the handlers are finished. */
export const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn++) await nextTurn()
}

let interactions = 0

/** Fields that make an interaction different from the others. */
export const nextInteraction = () => ({ id: String(700000000000000000n + BigInt(++interactions)) })

const answer = (rest: FakeRest, calls: Call[]): void => {
  let sent = 0
  rest.on("POST", "/interactions/:id/:token/callback", ({ body }) => {
    const { type, data = {} } = body as { type: number; data?: Call["data"] }
    calls.push({ name: callbacks[type] ?? String(type), data })
    return { resource: { message: fakeMessage(data as Partial<APIMessage>) } }
  })
  rest.on("POST", "/webhooks/:app/:token", ({ body }) => {
    calls.push({ name: "followUp", data: body as Call["data"] })
    return fakeMessage({ ...(body as Partial<APIMessage>), id: `90000000000000000${++sent}` })
  })
  rest.on("PATCH", "/webhooks/:app/:token/messages/:id", ({ body }, { id }) => {
    calls.push({ name: `edit ${id}`, data: body as Call["data"] })
    return fakeMessage(body as Partial<APIMessage>)
  })
  rest.on("DELETE", "/webhooks/:app/:token/messages/:id", (_request, { id }) => {
    calls.push({ name: `delete ${id}`, data: {} })
  })
}

interface TestBotOptions extends FakeGatewayOptions {
  config?: GlyriaConfig
  gateway?: FakeGateway
  store?: Store
}

/** Starts a bot with these handlers, without Discord. */
export const startBot = async (
  handlers: readonly GlyriaHandler[],
  options: TestBotOptions = {},
): Promise<TestBot> => {
  const { config = {}, gateway = new FakeGateway(options), store = new MemoryStore() } = options
  const rest = new FakeRest()
  const calls: Call[] = []
  const errors: unknown[] = []
  answer(rest, calls)
  const bot = new GlyriaBot({
    config: { ...config, store },
    handlers: [
      {
        kind: "event",
        name: "error",
        once: false,
        toListener: () => (payload) => errors.push((payload as { error: unknown }).error),
      },
      ...handlers,
    ],
    gateway,
    rest,
    token: "token",
  })
  await bot.start()
  const start = (interaction: object) =>
    gateway.emit("INTERACTION_CREATE", { ...interaction, ...nextInteraction() })
  const send = async (interaction: object): Promise<void> => {
    await start(interaction)
    await settle()
  }
  return { bot, gateway, rest, store, calls, errors, send, start }
}

/** Custom IDs of the buttons of a message, in order. */
export const buttonIds = (call: Call | undefined): string[] =>
  (call?.data.components ?? []).flatMap((row) =>
    "components" in row
      ? row.components.map((component) => (component as { custom_id: string }).custom_id)
      : [],
  )

/** A click on a button of a message sent by the bot. */
export const clickOn = (call: Call | undefined, index: number, changes: object = {}): object => ({
  ...fakeButtonInteraction(buttonIds(call)[index] ?? ""),
  message: fakeMessage(call?.data),
  ...changes,
})

/** Description of the first embed of a message. */
export const styledText = (call: Call | undefined): string | undefined =>
  call?.data.embeds?.[0]?.description
