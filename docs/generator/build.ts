import { cp, mkdir, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  defaultLanguage,
  languages,
  extraReferenceEntries,
  referenceEntry,
  siteUrl,
  strings,
} from "../site.config.js"
import { loadContent } from "./content.js"
import { checkExamples } from "./examples.js"
import { renderLanding } from "./landing.js"
import { renderPage } from "./layout.js"
import { htmlPath, landingPath, markdownPath } from "./links.js"
import { extractApi } from "./reference/extract.js"
import { searchIndex } from "./search.js"
import { llmsFull, llmsIndex, pageMarkdown } from "./llms.js"

const root = fileURLToPath(new URL("..", import.meta.url))
const output = join(root, "dist")

const repository = join(root, "..")
const entries = [referenceEntry, ...extraReferenceEntries].map((entry) => join(repository, entry))
const api = extractApi(entries, repository)
const examples = await checkExamples(join(root, "content"))
const { sites, missing } = await loadContent(join(root, "content"), api)
const files = new Map<string, string>(
  languages.map((language) => [landingPath(language), renderLanding(language)]),
)

/** The default language keeps the standard root location, `/llms.txt`. */
const prefix = (language: string) => (language === defaultLanguage ? "" : `${language}/`)

for (const site of sites) {
  const { language, pages } = site
  for (const page of pages) {
    files.set(htmlPath(page), renderPage(page, site))
    if (page.language === language) files.set(markdownPath(page), pageMarkdown(page, site))
  }
  const others = [
    `- [llms-full.txt](${siteUrl}/${prefix(language)}llms-full.txt)`,
    ...languages
      .filter((other) => other !== language)
      .map((other) => `- [${strings[other].name}](${siteUrl}/${prefix(other)}llms.txt)`),
  ]
  files.set(`${language}/search-index.js`, searchIndex(site))
  files.set(`${prefix(language)}llms.txt`, llmsIndex(site, others))
  files.set(`${prefix(language)}llms-full.txt`, llmsFull(site))
}

// Everything rendered without error: only now replace the previous build.
await rm(output, { recursive: true, force: true })
await Promise.all(
  [...files].map(async ([path, content]) => {
    const target = join(output, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content)
  }),
)
await cp(join(root, "theme"), join(output, "assets"), { recursive: true })

console.log(
  `docs: ${api.length} symbols, ${examples} examples checked, ${files.size} files written to docs/dist`,
)
if (missing.length) console.log(`docs: not translated yet\n  ${missing.join("\n  ")}`)
