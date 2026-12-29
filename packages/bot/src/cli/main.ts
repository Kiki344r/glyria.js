import { parseArgs } from "node:util"
import { CliError } from "./cliError.js"
import { type CliArguments, type CliCommand, commands } from "./commands.js"
import { commandHelp, generalHelp } from "./help.js"
import { output, printError } from "./output.js"
import { suggest } from "./suggest.js"
import { version } from "./version.js"

const findCommand = (name: string): CliCommand => {
  const command = commands.find((candidate) => candidate.name === name)
  if (command) return command
  const names = commands.map((candidate) => candidate.name)
  const [kind, help] = name.startsWith("-") ? ["flag", ""] : ["command", suggest(name, names)]
  throw new CliError(
    `Unknown ${kind} \`${name}\`.${help}\nRun \`glyria --help\` to see the commands.`,
  )
}

const parse = (command: CliCommand, args: readonly string[]): CliArguments & { help: boolean } => {
  const { tokens } = parseArgs({
    args: [...args],
    options: Object.fromEntries(
      Object.entries(command.flags).map(([name, { type }]) => [name, { type }]),
    ),
    strict: false,
    allowPositionals: true,
    tokens: true,
  })
  const flags: Record<string, string | boolean> = {}
  const positionals: string[] = []
  const refuse = (problem: string): never => {
    throw new CliError(`${problem}\nRun \`glyria ${command.name} --help\` to see how to use it.`)
  }
  for (const token of tokens) {
    if (token.kind === "positional") {
      positionals.push(token.value)
      if (positionals.length > (command.argument ? 1 : 0)) {
        refuse(`\`glyria ${command.name}\` does not expect \`${token.value}\`.`)
      }
    }
    if (token.kind !== "option") continue
    if (token.name === "help" || token.name === "h") return { positionals, flags, help: true }
    const flag = command.flags[token.name]
    if (!flag) {
      const known = Object.keys(command.flags).map((name) => `--${name}`)
      refuse(`Unknown flag \`${token.rawName}\`.${suggest(token.rawName, known)}`)
    } else if (flag.type === "string") {
      if (!token.value)
        refuse(`\`--${token.name}\` needs a value: \`--${token.name} <${flag.value}>\`.`)
      flags[token.name] = token.value!
    } else {
      if (token.value !== undefined) refuse(`\`--${token.name}\` does not take a value.`)
      flags[token.name] = true
    }
  }
  return { positionals, flags, help: false }
}

/**
 * Runs the CLI.
 * @param args - Arguments after `glyria`
 * @returns The exit code: 0, or 1 when something failed. `undefined` when the command keeps running
 */
export const main = async (args: readonly string[]): Promise<number | undefined> => {
  try {
    const [name = "--help", ...rest] = args
    if (name === "--version" || name === "-v") output.plain(version)
    else if (name === "--help" || name === "-h" || name === "help") {
      output.plain(rest[0] ? commandHelp(findCommand(rest[0])) : generalHelp(commands))
    } else {
      const command = findCommand(name)
      const { help, ...parsed } = parse(command, rest)
      if (help) output.plain(commandHelp(command))
      else {
        await command.run(parsed)
        if (command.staysAlive) return undefined
      }
    }
    return 0
  } catch (error) {
    printError(error)
    return 1
  }
}
