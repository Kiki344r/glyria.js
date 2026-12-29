import type { CliCommand } from "./commands.js"
import { bold, dim } from "./output.js"

const table = (rows: readonly (readonly [string, string])[]): string => {
  const width = Math.max(...rows.map(([name]) => name.length))
  return rows.map(([name, text]) => `  ${name.padEnd(width)}  ${dim(text)}`).join("\n")
}

const helpFlag = ["-h, --help", "Show this help"] as const

/** Help of the whole CLI. */
export const generalHelp = (commands: readonly CliCommand[]): string =>
  [
    `${bold("Usage")}  glyria <command>`,
    "",
    bold("Commands"),
    table(commands.map(({ name, summary }) => [name, summary])),
    "",
    bold("Flags"),
    table([helpFlag, ["-v, --version", "Show the version"]]),
    "",
    dim("Help of a command: glyria <command> --help"),
    dim("Documentation: https://js.glyria.app"),
  ].join("\n")

/** Help of one command. */
export const commandHelp = ({ name, summary, details, argument, flags }: CliCommand): string => {
  const rows = Object.entries(flags).map(
    ([flag, { value, description }]) =>
      [value ? `--${flag} <${value}>` : `--${flag}`, description] as const,
  )
  const usage = ["glyria", name, ...(argument ? [`[${argument}]`] : []), "[flags]"].join(" ")
  return [
    `${bold("Usage")}  ${usage}`,
    "",
    `${summary}.`,
    details,
    "",
    bold("Flags"),
    table([...rows, helpFlag]),
  ].join("\n")
}
