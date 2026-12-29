import type { Message } from "@glyria/core"
import { ComponentContext, MessageComponentContext } from "../context/componentContext.js"
import type { ContextInit } from "../context/route.js"

/** Context of a click on a button or on an item of an overflow menu. */
export class ButtonContext<
  Params extends object = object,
  InGuild extends boolean = boolean,
> extends MessageComponentContext<InGuild> {
  /** Parameters read from the custom ID. */
  readonly params: Params

  /** @internal */
  constructor(init: ContextInit, input: { params: Params }) {
    super(init)
    this.params = input.params
  }
}

/** Context of a choice in a select menu. */
export class SelectContext<
  Params extends object = object,
  Value = unknown,
  InGuild extends boolean = boolean,
> extends MessageComponentContext<InGuild> {
  /** Parameters read from the custom ID. */
  readonly params: Params
  /** What the user chose. Empty when the menu accepts no choice. */
  readonly values: readonly Value[]

  /** @internal */
  constructor(init: ContextInit, input: { params: Params; values: readonly Value[] }) {
    super(init)
    this.params = input.params
    this.values = input.values
  }
}

/** Context of a submitted modal. */
export class ModalContext<
  Params extends object = object,
  Fields extends object = object,
  InGuild extends boolean = boolean,
> extends ComponentContext<InGuild> {
  /** Parameters read from the custom ID. */
  readonly params: Params
  /** What the user filled in, by `customId` of the field. */
  readonly fields: Fields

  /** @internal */
  constructor(init: ContextInit, input: { params: Params; fields: Fields }) {
    super(init)
    this.params = input.params
    this.fields = input.fields
  }

  /** Message of the component that opened the modal. `undefined` when a command opened it. */
  get message(): Message | undefined {
    return this.source
  }
}
