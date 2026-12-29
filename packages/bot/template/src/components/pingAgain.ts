import { GlyriaComponent } from "@glyria/bot"

// Runs when someone clicks the button of /ping.
export default new GlyriaComponent()
  .setId("ping-again")
  .setType("button")
  .execute(async (ctx) => {
    await ctx.update(`Pong again, ${ctx.user}!`)
  })
