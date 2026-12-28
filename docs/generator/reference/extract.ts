import { relative } from "node:path"
import ts from "typescript"
import type { ApiSymbol, Doc, EnumMember, Method, Parameter, Property, Signature, SymbolKind } from "./model.js"

const printer = ts.createPrinter({ removeComments: true })
const print = (node: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile())
const inline = (node: ts.Node) => print(node).replace(/\s+/g, " ")

const has = (node: ts.Declaration, flag: ts.ModifierFlags) =>
  (ts.getCombinedModifierFlags(node) & flag) !== 0

const isExternal = (node: ts.Node) => {
  const file = node.getSourceFile().fileName
  return file.includes("/node_modules/")
}

/** Turns `{@link Name}` into `` `Name` ``, which the renderers link to its page. */
const plainLinks = (text: string) => text.replace(/\{@link(?:code|plain)?\s+([^\s|}]+)[^}]*\}/g, "`$1`").trim()

const typeParameterText = (nodes?: ts.NodeArray<ts.TypeParameterDeclaration>) =>
  nodes?.length ? `<${nodes.map(inline).join(", ")}>` : ""

/** Reads the public API from the exports of `entry`. */
export const extractApi = (entry: string, root: string): ApiSymbol[] => {
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    types: ["node"],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  })
  const checker = program.getTypeChecker()
  const file = program.getSourceFile(entry)
  const entryModule = file && checker.getSymbolAtLocation(file)
  if (!entryModule) throw new Error(`${entry} does not export anything`)

  // ===== DOCUMENTATION =====

  const readDoc = (source: ts.Symbol | ts.Signature | undefined): Doc => {
    const tags = source?.getJsDocTags(...((("flags" in source) ? [checker] : []) as [])) ?? []
    const all = (name: string) =>
      tags.filter((tag) => tag.name === name).map((tag) => plainLinks(ts.displayPartsToString(tag.text)))
    return {
      summary: plainLinks(ts.displayPartsToString(source?.getDocumentationComment(checker) ?? [])),
      examples: all("example"),
      returns: all("returns")[0] ?? "",
      throws: all("throws"),
      deprecated: all("deprecated")[0] ?? null,
    }
  }

  const isInternal = (symbol: ts.Symbol) =>
    symbol.getJsDocTags(checker).some((tag) => tag.name === "internal")

  // ===== SIGNATURES =====

  const typeText = (node: ts.TypeNode | undefined, fallback: () => ts.Type) =>
    node ? inline(node) : checker.typeToString(fallback(), undefined, ts.TypeFormatFlags.NoTruncation)

  const readSignature = (node: ts.SignatureDeclaration): Signature => {
    const signature = checker.getSignatureFromDeclaration(node)
    const parameters = node.parameters.map((parameter): Parameter => {
      const symbol = checker.getSymbolAtLocation(parameter.name)
      return {
        name: `${parameter.dotDotDotToken ? "..." : ""}${ts.isIdentifier(parameter.name) ? parameter.name.text : "options"}`,
        type: typeText(parameter.type, () => checker.getTypeAtLocation(parameter)),
        optional: Boolean(parameter.questionToken ?? parameter.initializer),
        description: plainLinks(
          ts.displayPartsToString(symbol?.getDocumentationComment(checker) ?? []),
        ).replace(/^-\s*/, ""),
      }
    })
    return {
      typeParameters: typeParameterText(node.typeParameters),
      parameters,
      returnType: ts.isConstructorDeclaration(node)
        ? ""
        : typeText(node.type, () => signature!.getReturnType()),
      doc: readDoc(signature),
    }
  }

  /** Overloads hide the implementation, which callers cannot use. */
  const readSignatures = (nodes: ts.SignatureDeclaration[]) => {
    const overloads = nodes.filter((node) => !("body" in node && node.body))
    return (overloads.length ? overloads : nodes).map(readSignature)
  }

  // ===== MEMBERS =====

  const readMembers = (owner: ts.Symbol, symbols: readonly ts.Symbol[], isStatic: boolean) => {
    const properties: Property[] = []
    const methods: Method[] = []

    for (const symbol of symbols) {
      const declarations = symbol.declarations ?? []
      const first = declarations[0]
      if (!first || isExternal(first) || isInternal(symbol)) continue
      if (has(first, ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) continue
      const nameNode = ts.getNameOfDeclaration(first)
      if (!nameNode || ts.isPrivateIdentifier(nameNode)) continue

      const name = nameNode.getText()
      const container = ts.isParameter(first) ? first.parent.parent : first.parent
      const parent =
        ts.isClassLike(container) || ts.isInterfaceDeclaration(container) ? container.name?.text : undefined
      const base = {
        name,
        anchor: `${isStatic ? "static-" : ""}${name.replace(/[^\w$]+/g, "")}`,
        isStatic,
        optional: (symbol.flags & ts.SymbolFlags.Optional) !== 0,
        inheritedFrom: parent && parent !== owner.name ? parent : null,
      }

      const callable = declarations.filter((d) => ts.isMethodDeclaration(d) || ts.isMethodSignature(d))
      if (callable.length) {
        methods.push({ ...base, signatures: readSignatures(callable) })
        continue
      }
      const getterOnly = declarations.some(ts.isGetAccessor) && !declarations.some(ts.isSetAccessor)
      const annotated = first as { type?: ts.TypeNode }
      properties.push({
        ...base,
        type: typeText(annotated.type, () => checker.getTypeOfSymbolAtLocation(symbol, first)),
        readonly: getterOnly || has(first, ts.ModifierFlags.Readonly),
        doc: readDoc(symbol),
      })
    }

    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
    return { properties: properties.sort(byName), methods: methods.sort(byName) }
  }

  // ===== SYMBOLS =====

  const exported = new Map(
    checker.getExportsOfModule(entryModule).map((symbol) => [
      symbol.name,
      symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol,
    ]),
  )

  /** `@events Name` on a class points to the interface that lists its events. */
  const readEvents = (symbol: ts.Symbol): Property[] => {
    const tag = symbol.getJsDocTags(checker).find(({ name }) => name === "events")
    if (!tag) return []
    const name = ts.displayPartsToString(tag.text).trim()
    const target = exported.get(name)
    if (!target) throw new Error(`${symbol.name}: @events ${name} is not exported`)
    const { properties } = readMembers(
      target,
      checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(target)),
      false,
    )
    return properties.map((event) => ({ ...event, anchor: `event-${event.name}`, inheritedFrom: null }))
  }

  const readSymbol = (name: string, symbol: ts.Symbol): ApiSymbol | null => {
    const declarations = (symbol.declarations ?? []).filter((node) => !isExternal(node))
    const find = <T extends ts.Declaration>(test: (node: ts.Node) => node is T) => declarations.find(test)
    const node =
      find(ts.isClassDeclaration) ??
      find(ts.isFunctionDeclaration) ??
      find(ts.isEnumDeclaration) ??
      find(ts.isVariableDeclaration) ??
      find(ts.isInterfaceDeclaration) ??
      find(ts.isTypeAliasDeclaration)
    if (!node || isInternal(symbol)) return null

    const source = node.getSourceFile()
    const create = (kind: SymbolKind, declaration: string, rest: Partial<ApiSymbol> = {}): ApiSymbol => ({
      kind,
      name,
      declaration,
      doc: readDoc(symbol),
      source: {
        file: relative(root, source.fileName).replaceAll("\\", "/"),
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      },
      constructors: [],
      properties: [],
      methods: [],
      events: [],
      members: [],
      signatures: [],
      ...rest,
    })
    const instanceMembers = () =>
      readMembers(symbol, checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(symbol)), false)

    if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
      const kind = ts.isClassDeclaration(node) ? "class" : "interface"
      const heritage = (token: ts.SyntaxKind) =>
        node.heritageClauses?.filter((clause) => clause.token === token).flatMap((c) => c.types.map(inline)) ?? []
      const parents = heritage(ts.SyntaxKind.ExtendsKeyword)
      const contracts = heritage(ts.SyntaxKind.ImplementsKeyword)
      const own = instanceMembers()
      const statics =
        kind === "class"
          ? readMembers(
              symbol,
              [...(symbol.exports?.values() ?? [])].filter((s) => !(s.flags & ts.SymbolFlags.Prototype)),
              true,
            )
          : { properties: [], methods: [] }
      const constructors = ts.isClassDeclaration(node)
        ? node.members
            .filter(ts.isConstructorDeclaration)
            .filter((c) => !has(c, ts.ModifierFlags.Private | ts.ModifierFlags.Protected))
        : []
      const abstract = has(node, ts.ModifierFlags.Abstract) ? "abstract " : ""
      return create(
        kind,
        `${abstract}${kind} ${name}${typeParameterText(node.typeParameters)}` +
          (parents.length ? ` extends ${parents.join(", ")}` : "") +
          (contracts.length ? ` implements ${contracts.join(", ")}` : ""),
        {
          constructors: readSignatures(constructors),
          properties: [...statics.properties, ...own.properties],
          methods: [...statics.methods, ...own.methods],
          events: readEvents(symbol),
        },
      )
    }

    if (ts.isFunctionDeclaration(node)) {
      return create("function", `function ${name}`, {
        signatures: readSignatures(declarations.filter(ts.isFunctionDeclaration)),
      })
    }

    if (ts.isEnumDeclaration(node)) {
      const members = node.members.map((member): EnumMember => {
        const memberName = member.name.getText()
        return {
          name: memberName,
          anchor: memberName.replace(/[^\w$]+/g, ""),
          value: JSON.stringify(checker.getConstantValue(member)) ?? "",
          doc: readDoc(checker.getSymbolAtLocation(member.name)),
        }
      })
      return create("enum", `enum ${name}`, { members })
    }

    if (ts.isTypeAliasDeclaration(node)) {
      const declaration = `type ${name}${typeParameterText(node.typeParameters)} = ${print(node.type)}`
      return create("type", declaration, ts.isTypeLiteralNode(node.type) ? instanceMembers() : {})
    }

    // `const run = () => {}` is a function for whoever calls it.
    const value = node.initializer
    if (value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) {
      return create("function", `function ${name}`, { signatures: [{ ...readSignature(value), doc: readDoc(symbol) }] })
    }
    const type = typeText(node.type, () => checker.getTypeAtLocation(node))
    return create("variable", `const ${name}: ${type}`)
  }

  return [...exported].flatMap(([name, symbol]) => readSymbol(name, symbol) ?? [])
}
