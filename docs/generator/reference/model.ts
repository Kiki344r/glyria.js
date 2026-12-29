/** What the generator knows about the public API. Shared by the HTML and Markdown output. */

export type SymbolKind = "class" | "function" | "enum" | "interface" | "type" | "variable"

/** Text of a TSDoc comment. All fields are Markdown. */
export interface Doc {
  summary: string
  examples: string[]
  returns: string
  throws: string[]
  deprecated: string | null
}

export interface Parameter {
  /** Includes `...` for rest parameters. */
  name: string
  type: string
  optional: boolean
  description: string
}

export interface Signature {
  typeParameters: string
  parameters: Parameter[]
  returnType: string
  doc: Doc
}

export interface Member {
  name: string
  anchor: string
  isStatic: boolean
  optional: boolean
  /** Name of the parent the member comes from, when it is not its own. */
  inheritedFrom: string | null
}

export interface Property extends Member {
  type: string
  readonly: boolean
  doc: Doc
}

export interface Method extends Member {
  /** More than one when the method is overloaded. */
  signatures: Signature[]
}

export interface EnumMember {
  name: string
  anchor: string
  value: string
  doc: Doc
}

export interface ApiSymbol {
  kind: SymbolKind
  name: string
  /** TypeScript declaration, without its members. */
  declaration: string
  /** Package to import it from. */
  package: string
  /** Index of its group in `referenceGroups`. */
  group: number
  doc: Doc
  source: { file: string; line: number }
  constructors: Signature[]
  properties: Property[]
  methods: Method[]
  events: Property[]
  members: EnumMember[]
  /** Call signatures of a function. */
  signatures: Signature[]
}

/** `login(token?: string): Promise<void>` */
export const signatureText = (
  name: string,
  { typeParameters, parameters, returnType }: Signature,
) => {
  const list = parameters.map((p) => `${p.name}${p.optional ? "?" : ""}: ${p.type}`).join(", ")
  return `${name}${typeParameters}(${list})${returnType ? `: ${returnType}` : ""}`
}
