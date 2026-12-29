import type { Message, User } from "@glyria/core"
import { ReplyContext } from "../context/replyContext.js"
import type { ContextInit } from "../context/route.js"

/**
 * Context of a slash command.
 * @typeParam Options - Options of the command, deduced from its definition
 */
export class CommandContext<
  Options extends object = object,
  InGuild extends boolean = boolean,
> extends ReplyContext<InGuild> {
  /** Options filled in by the user. An optional one can be `undefined`. */
  readonly options: Options

  /** @internal */
  constructor(init: ContextInit, input: { options: Options }) {
    super(init)
    this.options = input.options
  }
}

/** Context of a command used on a user. */
export class UserCommandContext<InGuild extends boolean = boolean> extends ReplyContext<InGuild> {
  /** User the command was used on. See `ctx.memberOf(ctx.target)` for the member. */
  readonly target: User

  /** @internal */
  constructor(init: ContextInit, input: { target: User }) {
    super(init)
    this.target = input.target
  }
}

/** Context of a command used on a message. */
export class MessageCommandContext<
  InGuild extends boolean = boolean,
> extends ReplyContext<InGuild> {
  /** Message the command was used on. */
  readonly target: Message

  /** @internal */
  constructor(init: ContextInit, input: { target: Message }) {
    super(init)
    this.target = input.target
  }
}
