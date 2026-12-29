import type { ApiSymbol, Doc, Property, Signature } from "./model.js"
import { signatureText } from "./model.js"

const code = (text: string) => `\`\`\`ts\n${text}\n\`\`\``
const join = (parts: (string | false)[]) => parts.filter(Boolean).join("\n\n")

const docText = (doc: Doc) =>
  join([
    doc.deprecated !== null && `**Deprecated.** ${doc.deprecated}`.trim(),
    doc.summary,
    Boolean(doc.returns) && `**Returns:** ${doc.returns}`,
    ...doc.throws.map((text) => `**Throws:** ${text}`),
    ...doc.examples.map((example) => (example.includes("```") ? example : code(example))),
  ])

const signature = (name: string, value: Signature, owner?: Doc) =>
  join([
    code(signatureText(name, value)),
    value.parameters
      .filter((parameter) => parameter.description)
      .map((parameter) => `- \`${parameter.name}\`: ${parameter.description}`)
      .join("\n"),
    docText(owner ?? value.doc),
  ])

const property = (value: Property) => {
  const modifiers = `${value.isStatic ? "static " : ""}${value.readonly ? "readonly " : ""}`
  return join([
    `### ${value.name}`,
    code(`${modifiers}${value.name}${value.optional ? "?" : ""}: ${value.type}`),
    value.inheritedFrom !== null && `Inherited from \`${value.inheritedFrom}\`.`,
    docText(value.doc),
  ])
}

const section = (title: string, items: string[]) =>
  items.length > 0 && join([`## ${title}`, ...items])

/** Page body for language models. Always in English, like the TSDoc comments. */
export const symbolMarkdown = (symbol: ApiSymbol) => {
  const type = symbol.kind === "interface" || symbol.kind === "type" ? "type " : ""
  const imported = code(`import ${type}{ ${symbol.name} } from "${symbol.package}"`)
  if (symbol.kind === "function") {
    return join([
      imported,
      ...symbol.signatures.map((value) => signature(`function ${symbol.name}`, value, value.doc)),
    ])
  }
  return join([
    imported,
    code(symbol.declaration),
    docText({ ...symbol.doc, summary: "" }),
    section(
      "Constructors",
      symbol.constructors.map((value) => signature("constructor", value)),
    ),
    section(
      "Members",
      symbol.members.map((member) =>
        join([`### ${member.name}`, code(`${member.name} = ${member.value}`), docText(member.doc)]),
      ),
    ),
    section("Properties", symbol.properties.map(property)),
    section(
      "Methods",
      symbol.methods.map((method) =>
        join([
          `### ${method.name}()`,
          method.inheritedFrom !== null && `Inherited from \`${method.inheritedFrom}\`.`,
          ...method.signatures.map((value) =>
            signature(`${method.isStatic ? "static " : ""}${method.name}`, value),
          ),
        ]),
      ),
    ),
    section("Events", symbol.events.map(property)),
  ])
}
