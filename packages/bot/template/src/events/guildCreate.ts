import { GlyriaEvent } from "@glyria/bot"

// Discord also sends this event for each server when the bot starts: `joined` tells them apart.
export default new GlyriaEvent().setName("guildCreate").execute(({ guild, joined }) => {
  if (joined) console.log(`Added to ${guild.name}`)
})
