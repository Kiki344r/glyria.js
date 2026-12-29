import { describe, expect, it } from "vitest"
import { diffCommands } from "../../../src/cli/deploy/diffCommands.js"
import { asSentByDiscord } from "../e2e/fakeDiscord.js"

const everywhere = { installTypes: [0] }
const ban = {
  name: "ban",
  description: "Ban a member",
  options: [
    { type: 6, name: "user", description: "Who", required: true },
    { type: 4, name: "days", description: "Days", required: false, min_value: 0, choices: [] },
  ],
}
const remoteBan = {
  ...ban,
  options: [
    { type: 6, name: "user", description: "Who", required: true, name_localizations: null },
    { type: 4, name: "days", description: "Days", min_value: 0 },
  ],
}

describe("diffCommands", () => {
  it("ignores what Discord adds", () => {
    const diff = diffCommands([ban], [asSentByDiscord(remoteBan, 1)], everywhere)
    expect(diff).toMatchObject({ added: [], changed: [], removed: [], unchanged: 1 })
  })

  it.each([
    ["context menus have an empty description", { type: 2, name: "Report" }, { description: "" }],
    ["the order of contexts", { name: "a", contexts: [1, 0] }, { contexts: [0, 1] }],
    ["every context", { name: "a" }, { contexts: [0, 1, 2] }],
    ["private channels without user install", { name: "a" }, { contexts: [0, 1] }],
    ["install types", { name: "a", integration_types: [0] }, {}],
    ["unset permissions", { name: "a", default_member_permissions: undefined }, {}],
    ["empty translations", { name: "a", name_localizations: {} }, {}],
  ])("sees no change: %s", (_reason, local, remote) => {
    const diff = diffCommands([local], [asSentByDiscord({ ...local, ...remote }, 1)], everywhere)
    expect(diff.changed).toEqual([])
  })

  it("follows the install types of the application", () => {
    const remote = asSentByDiscord({ name: "a", integration_types: [1, 0] }, 1)
    expect(diffCommands([{ name: "a" }], [remote], { installTypes: [0, 1] }).changed).toEqual([])
    expect(diffCommands([{ name: "a" }], [remote], everywhere).changed).toEqual([
      { name: "/a", changes: ["contexts", "installation types"] },
    ])
  })

  it("ignores in a server what only exists for global commands", () => {
    const remote = { ...asSentByDiscord({ name: "a" }, 1), integration_types: undefined }
    const local = { name: "a", contexts: [0], integration_types: [0, 1] }
    const diff = diffCommands([local], [remote], { guildId: "1", installTypes: [0] })
    expect(diff.changed).toEqual([])
  })

  it("names what changed", () => {
    const local = {
      ...ban,
      description: "New",
      default_member_permissions: "0",
      options: [
        { ...ban.options[0], description: "Whom" },
        { type: 3, name: "reason", description: "Why" },
      ],
    }
    expect(diffCommands([local], [asSentByDiscord(ban, 1)], everywhere).changed).toEqual([
      {
        name: "/ban",
        changes: [
          "permissions",
          "description",
          "option user: description",
          "new option reason",
          "option days removed",
        ],
      },
    ])
    const reversed = { ...ban, options: [...ban.options].reverse() }
    expect(diffCommands([reversed], [ban], everywhere).changed).toEqual([
      { name: "/ban", changes: ["order of the options"] },
    ])
  })

  it("tells commands of the same name and another type apart", () => {
    const user = { type: 2, name: "ban" }
    const diff = diffCommands([ban], [user], everywhere)
    expect(diff).toMatchObject({ added: ["/ban"], removed: ["ban (user command)"] })
    expect(diff.body).toEqual([ban])
  })

  it("keeps the entry point of an Activity", () => {
    const launch = asSentByDiscord({ type: 4, name: "launch", description: "Go", handler: 2 }, 1)
    const diff = diffCommands([], [launch], everywhere)
    expect(diff.removed).toEqual([])
    expect(diff.body).toMatchObject([{ type: 4, name: "launch", description: "Go", handler: 2 }])
  })
})
