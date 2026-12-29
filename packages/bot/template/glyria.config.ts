import { defineGlyriaConfig } from "@glyria/bot"

export default defineGlyriaConfig({
  // Events your bot receives. Commands and components need none.
  intents: ["Guilds"],
  presence: { activity: { type: "watching", name: "your server" } },
})
