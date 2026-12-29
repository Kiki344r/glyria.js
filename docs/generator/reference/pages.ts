import { defaultLanguage, referenceGroups, sections, strings } from "../../site.config.js"
import type { Language, Section } from "../../site.config.js"
import type { Page } from "../content.js"
import { symbolMarkdown } from "./markdown.js"
import type { ApiSymbol, SymbolKind } from "./model.js"

const folders: Record<SymbolKind, Section> = {
  class: "reference/classes",
  function: "reference/functions",
  enum: "reference/enums",
  interface: "reference/interfaces",
  type: "reference/types",
  variable: "reference/variables",
}

const firstLine = (text: string) => text.split("\n\n")[0]!.replace(/\s+/g, " ")

/** One page per symbol, plus an index. Only the labels around the content are translated. */
export const referencePages = (api: ApiSymbol[], site: Language): Page[] => {
  const text = strings[site]
  const symbols = api.map((symbol): Page => {
    const section = folders[symbol.kind]
    const doc = symbol.signatures[0]?.doc ?? symbol.doc
    return {
      id: `${section}/${symbol.name}`,
      site,
      language: defaultLanguage,
      section,
      title: symbol.name,
      description: firstLine(doc.summary) || `${symbol.kind} ${symbol.name}`,
      order: 0,
      body: symbolMarkdown(symbol),
      symbol,
    }
  })
  const body = referenceGroups.flatMap(({ title }, group) => {
    const kinds = sections.flatMap((section) => {
      const own = symbols.filter((page) => page.section === section && page.symbol!.group === group)
      if (!own.length) return []
      own.sort((a, b) => a.title.localeCompare(b.title))
      const rows = own.map(
        (page) => `- [${page.title}](${page.id.replace("reference/", "")}.md): ${page.description}`,
      )
      return `### ${text.sections[section]}\n\n${rows.join("\n")}`
    })
    return kinds.length ? [`## ${title[site]}`, ...kinds] : []
  })
  const index: Page = {
    id: "reference/index",
    site,
    language: defaultLanguage,
    section: null,
    title: text.reference.title,
    description: text.reference.description,
    order: 1,
    body: body.join("\n\n"),
  }
  return [index, ...symbols]
}
