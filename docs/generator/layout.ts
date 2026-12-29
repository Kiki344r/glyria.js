import { languages, referenceGroups, repoUrl, sections, siteUrl, strings } from "../site.config.js"
import { isReference } from "./content.js"
import type { Page, Site } from "./content.js"
import { htmlPath, landingPath, linkBetween, markdownPath, relative } from "./links.js"
import { createRenderer, escapeHtml } from "./markdown.js"
import { renderSymbol } from "./reference/html.js"

/** Above this many entries, only the group of the current page starts open. */
const openGroupsLimit = 80

/** Guide pages list the guide, reference pages list the API. */
const navigation = (page: Page, { pages }: Site) => {
  const text = strings[page.site]
  const visible = pages.filter((other) => isReference(other) === isReference(page))
  const item = (other: Page) => {
    const current = other.id === page.id ? ' aria-current="page"' : ""
    return `<li><a href="${linkBetween(page, other)}"${current}>${escapeHtml(other.title)}</a></li>`
  }
  const home = visible.filter((other) => other.section === null).map(item)
  /** Reference symbols are listed by domain inside each kind. */
  const entries = (own: Page[]) => {
    if (!isReference(page)) return own.map(item)
    return referenceGroups.flatMap(({ title }, group) => {
      const members = own.filter((other) => other.symbol?.group === group)
      if (!members.length) return []
      return `<li><p>${escapeHtml(title[page.site])}</p><ul>${members.map(item).join("")}</ul></li>`
    })
  }
  const groups = sections.flatMap((section) => {
    const own = visible.filter((other) => other.section === section)
    if (!own.length) return []
    const open = visible.length <= openGroupsLimit || section === page.section ? " open" : ""
    const count = isReference(page) ? ` <span>${own.length}</span>` : ""
    return `<details${open}><summary>${text.sections[section]}${count}</summary><ul>${entries(own).join("")}</ul></details>`
  })
  return `<ul>${home.join("")}</ul>${groups.join("\n")}`
}

/** Full HTML document for one page. Only the search box needs JavaScript. */
export const renderPage = (page: Page, site: Site) => {
  const text = strings[page.site]
  const path = htmlPath(page)
  const to = (target: string) => relative(path, target)
  const { render, headings } = createRenderer(page, site)
  const markdownLink = `<p class="source"><a href="${to(markdownPath(page))}" lang="${page.site}">${text.markdown}</a></p>`
  const article = page.symbol
    ? renderSymbol(page, page.symbol, site, to(markdownPath(page)))
    : `<h1>${escapeHtml(page.title)}</h1>
<p class="lead">${escapeHtml(page.description)}</p>
${markdownLink}
${render(page.body)}`
  const tab = (target: string, label: string, active: boolean) =>
    `<a href="${to(`${page.site}/${target}`)}"${active ? ' aria-current="true"' : ""}>${label}</a>`

  const alternates = languages
    .map(
      (lang) =>
        `<link rel="alternate" hreflang="${lang}" href="${siteUrl}/${lang}/${page.id}.html">`,
    )
    .join("\n")
  const languageLinks = languages
    .map((lang) => {
      const current = lang === page.site ? ' aria-current="true"' : ""
      return `<a href="${to(`${lang}/${page.id}.html`)}" lang="${lang}" hreflang="${lang}"${current} title="${strings[lang].name}">${lang.toUpperCase()}</a>`
    })
    .join("")
  const toc = headings
    .filter(({ level }) => level <= 3)
    .map(
      ({ id, text: label, level }) =>
        `<li class="level-${level}"><a href="#${id}">${label}</a></li>`,
    )
    .join("")
  const untranslated =
    page.language === page.site || isReference(page)
      ? ""
      : `<p class="notice" lang="${page.site}">${text.untranslated}</p>`

  return `<!doctype html>
<html lang="${page.site}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)} | Glyria.js</title>
<meta name="description" content="${escapeHtml(page.description)}">
<link rel="stylesheet" href="${to("assets/style.css")}">
<link rel="canonical" href="${siteUrl}/${page.language}/${page.id}.html">
${alternates}
<link rel="alternate" type="text/markdown" href="${to(markdownPath(page))}">
</head>
<body>
<a class="skip" href="#main-content">${text.skip}</a>
<header class="topbar">
<a class="wordmark" href="${to(landingPath(page.site))}">Glyria.js</a>
<nav class="tabs" aria-label="Sections">${tab("index.html", text.guide, !isReference(page))}${tab("reference/index.html", "API", isReference(page))}</nav>
<nav class="languages" aria-label="Language">${languageLinks}</nav>
<a class="repo" href="${repoUrl}">GitHub</a>
<button class="menu" type="button" popovertarget="site-navigation">${text.menu}</button>
</header>
<div class="shell${page.symbol ? " wide" : ""}">
<nav class="sidebar${isReference(page) ? " reference" : ""}" id="site-navigation" aria-label="Documentation" popover>
<form class="search" role="search" data-root="${to(`${page.site}/index.html`).replace("index.html", "")}" data-empty="${text.noResults}" hidden>
<input type="search" placeholder="${text.search}" aria-label="${text.search}" autocomplete="off" spellcheck="false"><kbd>/</kbd>
</form>
<ul class="results" hidden></ul>
<div class="tree">
${navigation(page, site)}
</div>
</nav>
<main id="main-content">
${untranslated}
<article lang="${page.language}">
${article}
</article>
</main>
${toc && !page.symbol ? `<aside class="toc"><h2>${text.onThisPage}</h2><ul>${toc}</ul></aside>` : ""}
</div>
<script src="${to(`${page.site}/search-index.js`)}" defer></script>
<script src="${to("assets/search.js")}" defer></script>
</body>
</html>
`
}
