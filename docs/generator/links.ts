import { posix } from "node:path"
import { defaultLanguage, siteUrl } from "../site.config.js"
import type { Language } from "../site.config.js"
import type { Page, Site } from "./content.js"

const isExternal = (href: string) => /^[a-z]+:/i.test(href)

/** Relative link between two files of the site, so it also works from disk. */
export const relative = (from: string, to: string) => posix.relative(posix.dirname(from), to)

export const landingPath = (language: Language) =>
  language === defaultLanguage ? "index.html" : `index.${language}.html`

export const htmlPath = (page: Page) => `${page.site}/${page.id}.html`

/** Link from one page to another. */
export const linkBetween = (from: Page, to: Page, suffix = "") =>
  relative(htmlPath(from), htmlPath(to)) + suffix

/** An untranslated page has no Markdown of its own: it points to the original. */
export const markdownPath = (page: Page) => `${page.language}/${page.id}.html.md`

/** Finds the page targeted by a source link such as `../guide/commands.md#options`. */
export const resolveLink = (page: Page, href: string, site: Site) => {
  if (isExternal(href) || href.startsWith("#")) return null
  const [path = "", anchor] = href.split("#")
  const id = posix.join(posix.dirname(page.id), path).replace(/\.md$/, "")
  const target = site.byId.get(id)
  if (!path.endsWith(".md") || !target) {
    throw new Error(`${page.language}/${page.id}.md: broken link "${href}"`)
  }
  return { target, suffix: anchor ? `#${anchor}` : "" }
}

/** Rewrites source links to absolute Markdown URLs, leaving code blocks untouched. */
export const absoluteLinks = (page: Page, site: Site) =>
  page.body
    .split(/(^```[\s\S]*?^```$)/m)
    .map((part) =>
      part.startsWith("```")
        ? part
        : part.replace(/\]\(([^)\s]+)\)/g, (link, href: string) => {
            const found = resolveLink(page, href, site)
            return found ? `](${siteUrl}/${markdownPath(found.target)}${found.suffix})` : link
          }),
    )
    .join("")
