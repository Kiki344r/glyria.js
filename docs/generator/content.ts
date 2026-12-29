import { readdir, readFile } from "node:fs/promises"
import { join, posix } from "node:path"
import { defaultLanguage, languages, sections } from "../site.config.js"
import type { Language, Section } from "../site.config.js"
import type { ApiSymbol } from "./reference/model.js"
import { referencePages } from "./reference/pages.js"

export interface Page {
  /** Path without language or extension, e.g. `guide/installation`. */
  id: string
  /** Language of the site this page is served in. */
  site: Language
  /** Language the text is written in. Differs from `site` when a translation is missing. */
  language: Language
  section: Section | null
  title: string
  description: string
  order: number
  /** Markdown source, without frontmatter. */
  body: string
  /** Set on reference pages, which are generated from the code. */
  symbol?: ApiSymbol
}

export interface Site {
  language: Language
  /** In navigation order. */
  pages: Page[]
  byId: Map<string, Page>
  /** Reference pages by symbol name. */
  symbols: Map<string, Page>
}

export const isReference = (page: Page) => page.id.startsWith("reference/")

const parse = (file: string, source: string) => {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replaceAll("\r\n", "\n"))
  if (!match) throw new Error(`${file}: missing frontmatter (title, description)`)

  const fields = new Map(
    match[1]!.split("\n").map((line) => {
      const colon = line.indexOf(":")
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()] as const
    }),
  )
  const title = fields.get("title")
  const description = fields.get("description")
  if (!title || !description) throw new Error(`${file}: "title" and "description" are required`)

  return { title, description, order: Number(fields.get("order") ?? 100), body: match[2]!.trim() }
}

const loadLanguage = async (root: string, language: Language): Promise<Map<string, Page>> => {
  const base = join(root, language)
  const files = (await readdir(base, { recursive: true })).filter((file) => file.endsWith(".md"))

  const pages = await Promise.all(
    files.map(async (file): Promise<Page> => {
      const id = file.replaceAll("\\", "/").replace(/\.md$/, "")
      const folder = posix.dirname(id)
      const section = sections.find((name) => name === folder) ?? null
      if (!section && id !== "index")
        throw new Error(`${language}/${file}: unknown section "${folder}"`)
      return {
        id,
        site: language,
        language,
        section,
        ...parse(file, await readFile(join(base, file), "utf8")),
      }
    }),
  )
  return new Map(pages.map((page) => [page.id, page]))
}

/** Loads every language, filling missing translations with the default language. */
export const loadContent = async (root: string, api: ApiSymbol[]) => {
  const loaded = await Promise.all(languages.map((language) => loadLanguage(root, language)))
  const reference = loaded[languages.indexOf(defaultLanguage)]!

  const sites: Site[] = []
  const missing: string[] = []

  languages.forEach((site, index) => {
    const own = loaded[index]!
    for (const id of own.keys()) {
      if (!reference.has(id)) throw new Error(`${site}/${id}.md has no ${defaultLanguage} version`)
    }
    const pages = [...reference.values()].map((original): Page => {
      const translated = own.get(original.id)
      if (translated) return { ...translated, order: original.order }
      missing.push(`${site}/${original.id}.md`)
      return { ...original, site }
    })
    pages.push(...referencePages(api, site))
    pages.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
    sites.push({
      language: site,
      pages,
      byId: new Map(pages.map((page) => [page.id, page])),
      symbols: new Map(pages.filter((page) => page.symbol).map((page) => [page.title, page])),
    })
  })

  return { sites, missing }
}
