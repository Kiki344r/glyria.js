/** Files a bot must not commit: its token, its store, and what can be rebuilt. */
const required = ["node_modules/", "dist/", ".glyria/", ".env"]

/** Adds the missing lines to a `.gitignore`. */
export const mergeGitignore = (existing = ""): string => {
  const lines = existing.split(/\r?\n/).map((line) => line.trim().replace(/^\/|\/$/g, ""))
  const missing = required.filter((entry) => !lines.includes(entry.replace(/\/$/, "")))
  if (!missing.length) return existing
  const separator = existing === "" || existing.endsWith("\n") ? "" : "\n"
  return `${existing}${separator}${missing.join("\n")}\n`
}
