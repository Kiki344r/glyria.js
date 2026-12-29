import type { Language } from "../site.config.js"

interface Landing {
  title: string
  lead: string
  start: string
  reference: string
  notice: string
  code: string
  features: { title: string; text: string }[]
  install: string
}

export const installCommand = "npx @glyria/bot@v2-dev init my-bot"

const sample = (words: {
  description: string
  user: string
  reason: string
  done: string
  typed: string
}) => `import { GlyriaCommand } from "@glyria/bot"

export default new GlyriaCommand()
  .setName("ban")
  .setDescription("${words.description}")
  .setGuildOnly()
  .requirePermissions(["BanMembers"])
  .addUserOption((o) =>
    o.setName("user").setDescription("${words.user}").setRequired())
  .addStringOption((o) =>
    o.setName("reason").setDescription("${words.reason}"))
  .execute(async (ctx) => {
    // ${words.typed}
    const { user, reason } = ctx.options
    await ctx.guild.members.ban(user.id, reason)
    await ctx.success(\`${words.done}\`)
  })`

/** Text of the landing page, one entry per language. */
export const landing: Record<Language, Landing> = {
  en: {
    title: "Discord bots in TypeScript, kept simple",
    lead: "One package, typed from the command to the reply.",
    start: "Get started",
    reference: "API reference",
    notice: "Version 2 is in development. What you see here can still change.",
    code: sample({
      description: "Ban a member",
      user: "Who to ban",
      reason: "Why",
      done: "${user.username} was banned",
      typed: "user: User, reason: string | undefined",
    }),
    features: [
      { title: "Typed options", text: "ctx.options takes its types from the command you defined." },
      {
        title: "Nothing extra to run",
        text: "Your bot starts on its own, without a cache or a service to install.",
      },
      { title: "Never stuck", text: "The raw Discord API and raw events are always within reach." },
      { title: "Readable by AI", text: "Every page also exists in Markdown, listed in llms.txt." },
    ],
    install: "Try the development version",
  },
  fr: {
    title: "Des bots Discord en TypeScript, tout simplement",
    lead: "Un seul paquet, typé de la commande à la réponse.",
    start: "Commencer",
    reference: "Référence de l'API",
    notice: "La version 2 est en développement. Ce que vous voyez ici peut encore changer.",
    code: sample({
      description: "Bannir un membre",
      user: "Qui bannir",
      reason: "Pourquoi",
      done: "${user.username} a été banni",
      typed: "user: User, reason: string | undefined",
    }),
    features: [
      {
        title: "Options typées",
        text: "ctx.options tire ses types de la commande que vous avez définie.",
      },
      {
        title: "Rien de plus à lancer",
        text: "Le bot démarre seul, sans cache ni service à installer.",
      },
      {
        title: "Jamais bloqué",
        text: "L'API Discord et les événements bruts restent toujours accessibles.",
      },
      {
        title: "Lisible par les IA",
        text: "Chaque page existe aussi en Markdown, listée dans llms.txt.",
      },
    ],
    install: "Essayer la version de développement",
  },
}
