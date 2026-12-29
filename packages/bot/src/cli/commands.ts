/** A flag of a command. */
export interface CliFlag {
  type: "string" | "boolean"
  /** Name of the value, for the help. */
  value?: string
  description: string
}

export interface CliArguments {
  positionals: readonly string[]
  flags: Readonly<Record<string, string | boolean | undefined>>
}

/** A command of the CLI. */
export interface CliCommand {
  name: string
  summary: string
  /** What the command does exactly, for its own help. */
  details: string
  /** Name of the positional argument, when the command takes one. */
  argument?: string
  flags: Readonly<Record<string, CliFlag>>
  /** Keeps running after `run()`, until a signal ends it. */
  staysAlive?: true
  /** Imports the code of the command, so that the others do not slow it down. */
  run(args: CliArguments): Promise<void>
}

export const commands: readonly CliCommand[] = [
  {
    name: "init",
    summary: "Create a bot project",
    details:
      "Creates the project in the folder <name>, or in the current folder without a name.\nNever overwrites a file.\nAsks whether to set up Prettier and ESLint, unless one of their flags is used.",
    argument: "name",
    flags: {
      prettier: { type: "boolean", description: "Set up Prettier, to format the code" },
      eslint: { type: "boolean", description: "Set up ESLint, to find mistakes" },
    },
    run: async ({ positionals, flags }) =>
      (await import("./init/init.js")).init(positionals[0], {
        prettier: flags["prettier"] === true,
        eslint: flags["eslint"] === true,
      }),
  },
  {
    name: "dev",
    summary: "Start the bot and restart it on every save",
    details:
      "The connection to Discord stays open while the bot restarts.\nPress Ctrl+C to stop the bot and take it offline.",
    flags: {},
    staysAlive: true,
    run: async () => (await import("./dev/dev.js")).dev(),
  },
  {
    name: "deploy",
    summary: "Register your commands with Discord",
    details:
      "Compares your commands with the ones Discord has, then sends them if something changed.\nCommands that are no longer in src/commands are removed.",
    flags: {
      guild: {
        type: "string",
        value: "id",
        description: "Register in a single server instead of everywhere",
      },
      "dry-run": { type: "boolean", description: "Print the changes without sending them" },
    },
    run: async ({ flags }) =>
      (await import("./deploy/deploy.js")).deploy({
        guildId: flags["guild"] as string | undefined,
        dryRun: flags["dry-run"] === true,
      }),
  },
  {
    name: "build",
    summary: "Check the types and compile the bot into dist/",
    details: "Uses the TypeScript version and the tsconfig.json of your project.",
    flags: {},
    run: async () => (await import("./build/build.js")).build(),
  },
  {
    name: "start",
    summary: "Start the compiled bot, in production",
    details:
      "Runs the files of dist/, so run `glyria build` first.\nCtrl+C (SIGINT) takes the bot offline. SIGTERM keeps its connection to Discord open for 60 seconds,\nso that a process manager can start the bot again without a cut.",
    flags: {},
    staysAlive: true,
    run: async () => (await import("./start/start.js")).start(),
  },
]
