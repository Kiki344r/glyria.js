import { readdir, readFile } from "node:fs/promises"
import { join, posix } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { landing } from "../content/landing.js"
import { defaultLanguage } from "../site.config.js"

/** A `ts` code block of the documentation, type-checked as a file of a bot project. */
interface Example {
  /** Where it is written, for errors. */
  source: string
  /** Line of its first line of code in the source. `0` when unknown. */
  line: number
  code: string
}

const root = fileURLToPath(new URL("..", import.meta.url))
/** Folder of the files given to the compiler. Nothing is written there. */
const virtual = join(root, ".examples")

/** A first line such as `// src/commands/ban.ts` names the file, for other blocks to import it. */
const namedFile = /^\/\/ ([\w./-]+\.ts)\b/

const readExamples = async (content: string): Promise<Map<string, Example>> => {
  const examples = new Map<string, Example>()
  const base = join(content, defaultLanguage)
  const pages = (await readdir(base, { recursive: true })).filter((file) => file.endsWith(".md"))

  for (const page of pages.sort()) {
    const folder = join(virtual, page.replace(/\.md$/, ""))
    const lines = (await readFile(join(base, page), "utf8")).split("\n")
    let block: string[] | undefined
    let start = 0
    let count = 0
    lines.forEach((text, index) => {
      if (block === undefined) {
        if (text !== "```ts") return
        block = []
        start = index + 2
        return
      }
      if (text !== "```") return void block.push(text)
      const name = namedFile.exec(block[0] ?? "")?.[1] ?? `example-${++count}.ts`
      const file = posix.join(folder, name)
      const source = `content/${defaultLanguage}/${page}`
      if (examples.has(file)) throw new Error(`${source}:${start}: two blocks are named ${name}`)
      examples.set(file, { source, line: start, code: block.join("\n") })
      block = undefined
    })
  }

  examples.set(join(virtual, "landing/src/commands/ban.ts"), {
    source: "content/landing.ts",
    line: 0,
    code: landing[defaultLanguage].code,
  })
  return examples
}

/**
 * Type-checks every `ts` block of the English pages and of the landing page against the sources of
 * the packages.
 * @throws With every error and its place in the documentation
 * @returns Number of examples checked
 */
export const checkExamples = async (content: string): Promise<number> => {
  const examples = await readExamples(content)
  const folders = new Set<string>()
  for (const file of examples.keys()) {
    for (let folder = posix.dirname(file); folder.startsWith(virtual); ) {
      folders.add(folder)
      folder = posix.dirname(folder)
    }
  }

  // The same options as a project made by `glyria init`.
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    customConditions: ["@glyria/source"],
    target: ts.ScriptTarget.ES2023,
    types: ["node"],
    strict: true,
    noUncheckedIndexedAccess: true,
    verbatimModuleSyntax: true,
    isolatedModules: true,
    skipLibCheck: true,
    noEmit: true,
  }
  const host = ts.createCompilerHost(options)
  const { fileExists, readFile: read, directoryExists, getSourceFile } = host
  host.fileExists = (file) => examples.has(file) || fileExists(file)
  host.readFile = (file) => examples.get(file)?.code ?? read(file)
  host.directoryExists = (folder) => folders.has(folder) || directoryExists!(folder)
  host.getSourceFile = (file, version, ...rest) => {
    const example = examples.get(file)
    return example
      ? ts.createSourceFile(file, example.code, version, true)
      : getSourceFile(file, version, ...rest)
  }

  const program = ts.createProgram([...examples.keys()], options, host)
  const errors = ts.getPreEmitDiagnostics(program).map((diagnostic) => {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n  ")
    const { file, start = 0 } = diagnostic
    const example = file && examples.get(file.fileName)
    if (!file || !example) return `${file?.fileName ?? "options"}: ${message}`
    const { line } = file.getLineAndCharacterOfPosition(start)
    return `${example.source}:${example.line + line}: ${message}`
  })
  if (errors.length) {
    throw new Error(`Examples of the documentation do not type-check:\n${errors.join("\n")}`)
  }
  return examples.size
}
