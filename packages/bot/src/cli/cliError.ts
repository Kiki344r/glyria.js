/** A problem the developer can fix. Its message is complete, so the CLI shows it without a stack. */
export class CliError extends Error {
  override readonly name: string = "CliError"
}
