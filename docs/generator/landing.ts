import { installCommand, landing } from "../content/landing.js"
import { defaultLanguage, languages, repoUrl, siteUrl, strings } from "../site.config.js"
import type { Language } from "../site.config.js"
import { landingPath } from "./links.js"
import { escapeHtml, highlight } from "./markdown.js"

/** Showcase page at the root of the site, one per language. */
export const renderLanding = (language: Language) => {
  const text = landing[language]
  const { guide, skip } = strings[language]
  const llms = language === defaultLanguage ? "llms.txt" : `${language}/llms.txt`

  const alternates = languages
    .map(
      (lang) => `<link rel="alternate" hreflang="${lang}" href="${siteUrl}/${landingPath(lang)}">`,
    )
    .join("\n")
  const languageLinks = languages
    .map((lang) => {
      const current = lang === language ? ' aria-current="true"' : ""
      return `<a href="${landingPath(lang)}" lang="${lang}" hreflang="${lang}"${current} title="${strings[lang].name}">${lang.toUpperCase()}</a>`
    })
    .join("")
  const features = text.features
    .map(
      (feature) =>
        `<div><h2>${escapeHtml(feature.title)}</h2><p>${escapeHtml(feature.text)}</p></div>`,
    )
    .join("\n")

  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glyria.js | ${escapeHtml(text.title)}</title>
<meta name="description" content="${escapeHtml(text.lead)}">
<meta property="og:title" content="Glyria.js">
<meta property="og:description" content="${escapeHtml(text.title)}">
<meta property="og:url" content="${siteUrl}/${landingPath(language)}">
<link rel="stylesheet" href="assets/style.css">
<link rel="canonical" href="${siteUrl}/${landingPath(language)}">
${alternates}
<link rel="alternate" type="text/plain" href="${llms}" title="llms.txt">
</head>
<body class="landing">
<a class="skip" href="#main-content">${skip}</a>
<header class="topbar">
<a class="wordmark" href="${landingPath(language)}" aria-current="page">Glyria.js</a>
<nav class="tabs" aria-label="Sections"><a href="${language}/index.html">${guide}</a><a href="${language}/reference/index.html">API</a></nav>
<nav class="languages" aria-label="Language">${languageLinks}</nav>
<a class="repo" href="${repoUrl}">GitHub</a>
</header>
<main id="main-content">
<section class="hero">
<div>
<h1>${escapeHtml(text.title)}</h1>
<p class="lead">${escapeHtml(text.lead)}</p>
<p class="actions"><a class="button primary" href="${language}/guide/installation.html">${text.start}</a><a class="button" href="${language}/reference/index.html">${text.reference}</a></p>
<p class="status">${escapeHtml(text.notice)}</p>
</div>
${highlight(text.code, "ts")}
</section>
<section class="features">
${features}
</section>
<section class="install">
<h2>${text.install}</h2>
${highlight(installCommand, "bash")}
</section>
</main>
</body>
</html>
`
}
