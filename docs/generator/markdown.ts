import { Marked } from "marked"
import { createCssVariablesTheme, createHighlighter } from "shiki"
import type { Page, Site } from "./content.js"
import { linkBetween, resolveLink } from "./links.js"

export interface Heading {
  id: string
  text: string
  level: number
}

export const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

const slugify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

const highlighter = await createHighlighter({
  themes: [createCssVariablesTheme({ name: "glyria", variablePrefix: "--code-" })],
  langs: ["ts", "js", "bash", "json", "ini", "dockerfile"],
})

/** Colors a code block. The colors come from `theme/tokens.css`. */
export const highlight = (code: string, language = "text") => {
  const lang = highlighter.getLoadedLanguages().includes(language) ? language : "text"
  return highlighter.codeToHtml(code, { lang, theme: "glyria" })
}

/** Renders Markdown as seen from `page`, collecting headings for the table of contents. */
export const createRenderer = (page: Page, site: Site) => {
  const headings: Heading[] = []
  const slugs = new Map<string, number>()

  /** Finds `GlyriaClient`, `memoryCache()` or `GlyriaClient.login()`. */
  const symbolLink = (code: string) => {
    const [name = "", member] = code.replace(/\(\)$/, "").split(".")
    const target = site.symbols.get(name)
    if (!target?.symbol) return null
    if (member === undefined) return target.id === page.id ? null : linkBetween(page, target)
    const { properties, methods, members } = target.symbol
    const found = [...properties, ...methods, ...members].find((item) => item.name === member)
    return found ? linkBetween(page, target, `#${found.anchor}`) : null
  }

  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens)
        const text = this.parser.parseInline(tokens, this.parser.textRenderer)
        const slug = slugify(text)
        const count = slugs.get(slug) ?? 0
        slugs.set(slug, count + 1)
        const id = count ? `${slug}-${count}` : slug
        headings.push({ id, text, level: depth })
        return `<h${depth} id="${id}"><a href="#${id}">${html}</a></h${depth}>\n`
      },
      code({ text, lang }) {
        return highlight(text, lang)
      },
      // `GlyriaClient` in a sentence or a table links to its reference page.
      codespan({ text }) {
        const code = `<code>${escapeHtml(text)}</code>`
        const href = symbolLink(text)
        return href ? `<a href="${href}">${code}</a>` : code
      },
      link({ href, tokens }) {
        const found = resolveLink(page, href, site)
        const url = found ? linkBetween(page, found.target, found.suffix) : href
        return `<a href="${escapeHtml(url)}">${this.parser.parseInline(tokens)}</a>`
      },
      table({ header, rows }) {
        const cells = (tag: string, row: typeof header) =>
          `<tr>${row.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join("")}</tr>`
        return `<div class="table" tabindex="0"><table><thead>${cells("th", header)}</thead><tbody>${rows
          .map((row) => cells("td", row))
          .join("")}</tbody></table></div>\n`
      },
    },
  })

  return { render: (source: string) => marked.parse(source, { async: false }), headings }
}
