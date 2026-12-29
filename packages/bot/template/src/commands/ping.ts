import { actionRow, button, GlyriaCommand } from "@glyria/bot"
import pingAgain from "../components/pingAgain.js"

export default new GlyriaCommand()
  .setName("ping")
  .setDescription("Check that the bot is alive")
  .execute(async (ctx) => {
    await ctx.reply({
      content: "Pong!",
      components: [actionRow(button({ customId: pingAgain.customId(), label: "Again" }))],
    })
  })
