import { existsSync } from "node:fs"
import { join } from "node:path"
import { resolveToken } from "@glyria/core"
import { CliError } from "./cliError.js"

/** Loads `.env`. A variable that is already set keeps its value, as hosting services expect. */
export const loadEnvironment = (root: string): void => {
  const path = join(root, ".env")
  if (existsSync(path)) process.loadEnvFile(path)
}

/** @throws {@link CliError} when `TOKEN` is missing or cannot be a token */
export const findToken = (): string => {
  if (!process.env["TOKEN"]?.trim()) {
    throw new CliError(
      "No bot token found. Copy it from the Bot page of https://discord.com/developers/applications, and paste it in .env: TOKEN=your_token",
    )
  }
  try {
    return resolveToken()
  } catch (error) {
    throw new CliError((error as Error).message, { cause: error })
  }
}
