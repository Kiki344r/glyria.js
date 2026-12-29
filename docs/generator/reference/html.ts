import { externalTypes, repoUrl, sourceBranch, strings } from "../../site.config.js"
import type { Page, Site } from "../content.js"
import { linkBetween } from "../links.js"
import { createRenderer, escapeHtml, highlight } from "../markdown.js"
import type { ApiSymbol, Doc, Member, Property, Signature } from "./model.js"
import { signatureText } from "./model.js"

const keywords = new Set(
  "abstract any bigint boolean class const enum extends false function implements infer interface is keyof never null number object readonly static string symbol this true type typeof undefined unique unknown void".split(
    " ",
  ),
)

/** Full reference page of a symbol, laid out like the discord.js documentation. */
export const renderSymbol = (page: Page, symbol: ApiSymbol, site: Site, markdownHref: string) => {
  const { reference: text, markdown } = strings[page.site]
  const { render } = createRenderer(page, site)

  /** Colors TypeScript code and links every known type to its page. */
  const code = (source: string) =>
    source.replace(/"(?:[^"\\]|\\.)*"|[A-Za-z_$][\w$]*|[^"A-Za-z_$]+/g, (token, offset: number) => {
      const safe = escapeHtml(token)
      if (token.startsWith('"')) return `<span class="string">${safe}</span>`
      if (!/^[A-Za-z_$]/.test(token)) return safe
      const isName = /^\??:/.test(source.slice(offset + token.length))
      if (isName) return safe
      if (keywords.has(token)) return `<span class="keyword">${safe}</span>`
      const target = site.symbols.get(token)
      if (target?.id === page.id) return safe
      const href = target
        ? linkBetween(page, target)
        : Object.hasOwn(externalTypes, token) && externalTypes[token]
      return href ? `<a href="${href}">${safe}</a>` : safe
    })

  const example = (source: string) =>
    render(source.includes("```") ? source : `\`\`\`ts\n${source}\n\`\`\``)

  const docHtml = (doc: Doc) =>
    [
      doc.deprecated !== null &&
        `<div class="deprecated"><strong>${text.deprecated}</strong> ${render(doc.deprecated)}</div>`,
      render(doc.summary),
      doc.returns &&
        `<div class="detail"><strong>${text.returns}</strong> ${render(doc.returns)}</div>`,
      ...doc.throws.map(
        (reason) => `<div class="detail"><strong>${text.throws}</strong> ${render(reason)}</div>`,
      ),
      doc.examples.length > 0 &&
        `<p class="label">${text.example}</p>${doc.examples.map(example).join("")}`,
    ]
      .filter(Boolean)
      .join("")

  const parameters = (signature: Signature) => {
    const documented = signature.parameters.filter((parameter) => parameter.description)
    if (!documented.length) return ""
    const rows = documented.map(
      (parameter) =>
        `<dt><code>${escapeHtml(parameter.name)}</code></dt><dd>${render(parameter.description)}</dd>`,
    )
    return `<dl>${rows.join("")}</dl>`
  }

  const badges = (member: Member & { readonly?: boolean }, deprecated: boolean) =>
    [
      deprecated && "deprecated",
      member.isStatic && "static",
      member.readonly && "readonly",
      member.optional && "optional",
    ]
      .filter((label) => label !== false && label !== undefined)
      .map((label) => `<span class="badge ${label}">${label}</span>`)
      .join("")

  const inherited = ({ inheritedFrom }: Member) =>
    inheritedFrom
      ? `<p class="inherited">${text.inheritedFrom} <code>${code(inheritedFrom)}</code></p>`
      : ""

  /** The name links to itself, so any member can be shared. */
  const title = (anchor: string, name: string, rest: string, labels = "") =>
    `<h3 id="${anchor}">${labels}<code><a class="name" href="#${anchor}">${escapeHtml(name)}</a>${rest}</code></h3>`

  const property = (value: Property) =>
    `<section class="member">${title(
      value.anchor,
      value.name,
      `${value.optional ? "?" : ""}: ${code(value.type)}`,
      badges(value, value.doc.deprecated !== null),
    )}${docHtml(value.doc)}${inherited(value)}</section>`

  const call = (signature: Signature) => code(signatureText("", signature))

  // Page-level ids contain a dash, so they never clash with the name of a member.
  const block = (id: string, label: string, items: string[]) =>
    items.length ? `<h2 id="section-${id}">${label}</h2>${items.join("")}` : ""

  const contents = () => {
    const groups = [
      [text.properties, symbol.properties],
      [text.methods, symbol.methods],
      [text.events, symbol.events],
      [text.members, symbol.members],
    ] as const
    const lists = groups
      .filter(([, items]) => items.length)
      .map(
        ([label, items]) =>
          `<div><p>${label}</p><ul>${items
            .map((item) => `<li><a href="#${item.anchor}">${escapeHtml(item.name)}</a></li>`)
            .join("")}</ul></div>`,
      )
    return lists.length
      ? `<details class="contents" open><summary>${text.contents}</summary><div>${lists.join("")}</div></details>`
      : ""
  }

  const { file, line } = symbol.source
  // Enums of Discord come from a dependency, whose files are not in the repository.
  const sourceLink = file.startsWith("node_modules/")
    ? ""
    : ` <a href="${repoUrl}/blob/${sourceBranch}/${file}#L${line}">${text.source}</a>`

  const isFunction = symbol.kind === "function"
  const imported = `import ${symbol.kind === "interface" || symbol.kind === "type" ? "type " : ""}{ ${symbol.name} } from "${symbol.package}"`

  const declaration = isFunction
    ? symbol.signatures.map(
        (signature) =>
          `<pre><code>${code(signatureText(symbol.declaration, signature))}</code></pre>`,
      )
    : [`<pre><code>${code(symbol.declaration)}</code></pre>`]

  return `<div class="symbol">
<p class="source"><a href="${markdownHref}">${markdown}</a>${sourceLink}</p>
<h1><span class="kind">${symbol.kind}</span> ${escapeHtml(symbol.name)}</h1>
${highlight(imported, "ts")}
${declaration.join("")}
${docHtml(isFunction ? (symbol.signatures[0]?.doc ?? symbol.doc) : symbol.doc)}
${isFunction ? symbol.signatures.map(parameters).join("") : ""}
${contents()}
${block(
  "constructors",
  text.constructors,
  symbol.constructors.map(
    (signature, index) =>
      `<section class="member">${title(index ? `constructor-${index}` : "constructor", "constructor", call(signature))}${docHtml(signature.doc)}${parameters(signature)}</section>`,
  ),
)}
${block("properties", text.properties, symbol.properties.map(property))}
${block(
  "methods",
  text.methods,
  symbol.methods.map(
    (method) =>
      `<section class="member">${method.signatures
        .map(
          (signature, index) =>
            title(
              index ? `${method.anchor}-${index}` : method.anchor,
              method.name,
              call(signature),
              badges(method, signature.doc.deprecated !== null),
            ) +
            docHtml(signature.doc) +
            parameters(signature),
        )
        .join("")}${inherited(method)}</section>`,
  ),
)}
${block("events", text.events, symbol.events.map(property))}
${block(
  "members",
  text.members,
  symbol.members.map(
    (member) =>
      `<section class="member">${title(member.anchor, member.name, ` = ${code(member.value)}`)}${docHtml(member.doc)}</section>`,
  ),
)}
</div>`
}
