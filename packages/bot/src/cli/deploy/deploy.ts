import { once } from "node:events"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline/promises"
import { type Rest, RestError } from "@glyria/core"
import { SocketRest } from "@glyria/rest"
import { GlyriaProcess } from "@glyria/socket"
import { loadCommands } from "../../loader/loadProject.js"
import type { AnyCommand } from "../../runtime/handler.js"
import { CliError } from "../cliError.js"
import { findToken, loadEnvironment } from "../environment.js"
import { bold, dim, output } from "../output.js"
import { type CommandsDiff, diffCommands, displayName } from "./diffCommands.js"

/** Commands an app can have in each scope, by type. */
const limits = [
  { type: 1, count: 100, name: "slash commands" },
  { type: 2, count: 15, name: "user commands" },
  { type: 3, count: 15, name: "message commands" },
]

export interface DeployOptions {
  guildId: string | undefined
  dryRun: boolean
}

/** What {@link deployCommands} needs. */
export interface DeployContext extends DeployOptions {
  rest: Rest
  /** Asks before commands are removed. */
  confirm(question: string): Promise<boolean>
}

/** `glyria deploy` */
export const deploy = async (options: DeployOptions): Promise<void> => {
  const root = process.cwd()
  if (options.guildId !== undefined && !/^\d{17,20}$/.test(options.guildId)) {
    throw new CliError(
      `"${options.guildId}" is not a server ID. Turn on Developer Mode in Discord, then right-click the server and choose Copy Server ID.`,
    )
  }
  loadEnvironment(root)
  // A production image can contain only the build.
  const files = existsSync(join(root, "glyria.config.ts")) ? "sources" : "build"
  const handlers = await loadCommands(root, files)
  const commands = handlers.map((handler) => (handler as AnyCommand).toJSON())
  const { open } = new GlyriaProcess({ directory: root })
  const rest = new SocketRest({ open, token: findToken(), onWarning: output.warn })
  try {
    await deployCommands(commands, { ...options, rest, confirm })
  } finally {
    rest.close()
  }
}

/** A script cannot answer: running the command is enough of an agreement there. */
const confirm = async (question: string): Promise<boolean> => {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return true
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    // Ctrl+C makes the question fail. Ctrl+D closes the terminal, and the question never ends.
    const closed = once(terminal, "close").then(() => "no")
    const answered = terminal.question(`${question} (y/N) `).catch(() => "no")
    const answer = await Promise.race([answered, closed])
    return /^y(es)?$/i.test(answer.trim())
  } finally {
    terminal.close()
  }
}

/** Compares the commands with the ones Discord has, then replaces them if something changed. */
export const deployCommands = async (
  commands: readonly object[],
  { rest, guildId, dryRun, confirm }: DeployContext,
): Promise<void> => {
  checkLimits(commands)
  const application = await rest
    .request<{ id: string; name: string; integration_types_config?: object }>({
      method: "GET",
      path: "/applications/@me",
    })
    .catch(explainRefusal)
  const scope = guildId === undefined ? "" : `/guilds/${guildId}`
  const path = `/applications/${application.id}${scope}/commands`
  const current = await rest
    .request<object[]>({ method: "GET", path, query: { with_localizations: true } })
    .catch(explainRefusal)
  const installTypes = Object.keys(application.integration_types_config ?? {}).map(Number)
  const diff = diffCommands(commands, current, { guildId, installTypes })

  const place = guildId === undefined ? "in every server" : `in the server ${guildId}`
  output.plain(`${bold(application.name)} ${dim(place)}`)
  const changes = diff.added.length + diff.changed.length + diff.removed.length
  if (!changes) return output.success(`Nothing to deploy: ${count(diff.unchanged)} up to date.`)
  show(diff)
  if (dryRun) return output.info("Dry run: nothing was sent to Discord.")
  if (diff.removed.length) {
    const question = `Remove ${count(diff.removed.length)} from Discord?`
    if (!(await confirm(question))) return output.info("Nothing was sent to Discord.")
  }
  await rest
    .request({ method: "PUT", path, body: diff.body })
    .catch((error: unknown) => explainRefusal(error, diff.body))
  output.success(`Deployed ${count(commands.length)}.`)
  output.plain(
    dim(
      `  Add the bot to a server: https://discord.com/oauth2/authorize?client_id=${application.id}&scope=bot+applications.commands`,
    ),
  )
}

const count = (total: number): string => `${total} command${total === 1 ? "" : "s"}`

const show = ({ added, changed, removed, unchanged }: CommandsDiff): void => {
  for (const name of added) output.plain(`  + ${name} ${dim("new")}`)
  for (const { name, changes } of changed) output.plain(`  ~ ${name} ${dim(changes.join(", "))}`)
  if (unchanged) output.plain(dim(`  = ${unchanged} unchanged`))
  if (!removed.length) return
  for (const name of removed) output.plain(`  - ${name}`)
  output.warn(
    `${count(removed.length)} will be removed from Discord, with the permissions set by servers, because no file of src/commands defines ${removed.length === 1 ? "it" : "them"}.`,
  )
}

const checkLimits = (commands: readonly object[]): void => {
  for (const { type, count: limit, name } of limits) {
    const total = commands.filter((command) => ((command as { type?: number }).type ?? 1) === type)
    if (total.length <= limit) continue
    throw new CliError(
      `Discord accepts ${limit} ${name} at most, and your bot has ${total.length}. Group some of them as subcommands.`,
    )
  }
}

/** Says what to do about a refusal, and names the commands Discord only knows by their position. */
const explainRefusal = (error: unknown, body: readonly object[] = []): never => {
  if (!(error instanceof RestError)) throw error
  if (error.status === 401) {
    throw new CliError(
      "Discord rejected the bot token. Copy a new one from the Bot page of the Developer Portal into .env.",
    )
  }
  if (error.code === 50001) {
    throw new CliError(
      "The bot has no access to this server. Check the ID, and invite the bot with the scope `applications.commands`.",
    )
  }
  const lines = error.fields.map(({ field, message }) => {
    const [index, ...rest] = field.split(".")
    const command = body[Number(index)]
    return command
      ? `${displayName(command)}, ${rest.join(".")}: ${message}`
      : `${field}: ${message}`
  })
  if (!lines.length) throw error
  throw new CliError(`Discord refused the commands:\n${lines.join("\n")}`)
}
