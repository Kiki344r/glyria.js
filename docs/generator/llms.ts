import { sections, siteUrl, strings } from "../site.config.js"
import type { Page, Site } from "./content.js"
import { absoluteLinks, markdownPath } from "./links.js"

/** Markdown served next to a page: same text as the HTML, with absolute links. */
export const pageMarkdown = (page: Page, site: Site) => {
  const body = absoluteLinks(page, site)
  return `# ${page.title}\n\n> ${page.description}\n\n_${strings[page.language].preview}_\n\n${body}\n`
}

/** Short index for language models, in the llmstxt.org format. */
export const llmsIndex = ({ language, pages }: Site, others: string[]) => {
  const text = strings[language]
  const entry = (page: Page) => `- [${page.title}](${siteUrl}/${markdownPath(page)}): ${page.description}`
  const groups = sections.flatMap((section) => {
    const own = pages.filter((page) => page.section === section)
    return own.length ? `## ${text.sections[section]}\n\n${own.map(entry).join("\n")}` : []
  })
  const home = pages.filter((page) => page.section === null).map(entry)
  return `# Glyria.js\n\n> ${text.tagline}\n\n${text.preview}\n\n${home.join("\n")}\n\n${groups.join("\n\n")}\n\n## Optional\n\n${others.join("\n")}\n`
}

/** The whole documentation in one file, in navigation order. */
export const llmsFull = (site: Site) => {
  const ordered = [null, ...sections].flatMap((section) => site.pages.filter((page) => page.section === section))
  return ordered.map((page) => pageMarkdown(page, site)).join("\n---\n\n")
}
