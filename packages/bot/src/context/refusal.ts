/** Stops a handler with a message for the user. It is not an error of the bot. */
export class Refusal extends Error {
  override readonly name = "Refusal"
}
