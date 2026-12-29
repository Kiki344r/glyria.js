import { MessageComponentContext } from "../context/componentContext.js"

/** Responds to an interaction that has no handler, or before its handler is known. */
export class NoticeContext extends MessageComponentContext {}
