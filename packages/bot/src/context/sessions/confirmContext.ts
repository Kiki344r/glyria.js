import { MessageComponentContext } from "../componentContext.js"
import type { ContextInit } from "../route.js"
import { disableButtons } from "./sessionId.js"

/** Context of the click on the button that accepts. */
class ConfirmClickContext<
  InGuild extends boolean = boolean,
> extends MessageComponentContext<InGuild> {
  constructor(init: ContextInit) {
    const { message } = init.interaction as { message?: { components?: object[] } }
    const components = (message?.components ?? []).map(disableButtons) as never[]
    super(init, { replaced: true, disabled: { components } })
  }
}

/**
 * Context of `onConfirm()`. The next response, such as `ctx.success()`, replaces the question. It
 * also contains what the user had given at first, such as `options`.
 * @typeParam Input - What the user had given
 */
export type ConfirmContext<
  Input extends object = object,
  InGuild extends boolean = boolean,
> = MessageComponentContext<InGuild> & Input

/** Creates the context of `onConfirm()`. */
export const createConfirmContext = (init: ContextInit, input: object): ConfirmContext =>
  Object.assign(new ConfirmClickContext(init), input)
