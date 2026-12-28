/** Everything about the docs site that is not page content. */

/** Public address, without a trailing slash. The deployment workflow sets `SITE_URL`. */
export const siteUrl = (process.env.SITE_URL || "https://js.glyria.app").replace(/\/$/, "")
export const repoUrl = "https://github.com/Kiki344r/glyria.js"
/** Branch opened by the "Source" links. */
export const sourceBranch = "v2"

/** File whose exports become the reference, from the repository root. */
export const referenceEntry = "docs/sample/index.ts"

/** Types that are not ours but deserve a link. */
const mdn = "https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects"
const utility = "https://www.typescriptlang.org/docs/handbook/utility-types.html"
export const externalTypes: Record<string, string> = {
  Date: `${mdn}/Date`,
  Error: `${mdn}/Error`,
  Map: `${mdn}/Map`,
  Promise: `${mdn}/Promise`,
  Set: `${mdn}/Set`,
  Partial: `${utility}#partialtype`,
  Record: `${utility}#recordkeys-type`,
  Required: `${utility}#requiredtype`,
}

/** The first language is the default: missing pages fall back to it. */
export const languages = ["en", "fr"] as const
export type Language = (typeof languages)[number]
export const defaultLanguage: Language = languages[0]

/** Navigation order. A page belongs to the section matching its folder in `content/<lang>/`. */
export const sections = [
  "guide",
  "modules",
  "configuration",
  "cli",
  "reference/classes",
  "reference/functions",
  "reference/enums",
  "reference/interfaces",
  "reference/types",
  "reference/variables",
] as const
export type Section = (typeof sections)[number]

interface Strings {
  name: string
  tagline: string
  menu: string
  skip: string
  onThisPage: string
  markdown: string
  untranslated: string
  /** Shown on every page, HTML and Markdown. Remove once the content is real. */
  preview: string
  guide: string
  search: string
  noResults: string
  sections: Record<Section, string>
  reference: {
    title: string
    description: string
    contents: string
    constructors: string
    properties: string
    methods: string
    events: string
    members: string
    source: string
    example: string
    returns: string
    throws: string
    deprecated: string
    inheritedFrom: string
  }
}

export const strings: Record<Language, Strings> = {
  en: {
    name: "English",
    tagline: "TypeScript framework for Discord bots.",
    menu: "Menu",
    skip: "Skip to content",
    onThisPage: "On this page",
    markdown: "View as Markdown",
    untranslated: "This page is not translated yet.",
    preview: "Design preview: this content is placeholder text and does not describe a released API.",
    sections: {
      guide: "Guide",
      modules: "Official modules",
      configuration: "Configuration",
      cli: "CLI",
      "reference/classes": "Classes",
      "reference/functions": "Functions",
      "reference/enums": "Enums",
      "reference/interfaces": "Interfaces",
      "reference/types": "Types",
      "reference/variables": "Variables",
    },
    guide: "Guide",
    search: "Search",
    noResults: "No result",
    reference: {
      title: "API reference",
      description: "Every class, function, enum, interface, type and variable exported by Glyria.js.",
      contents: "Table of contents",
      constructors: "Constructors",
      properties: "Properties",
      methods: "Methods",
      events: "Events",
      members: "Members",
      source: "Source",
      example: "Example",
      returns: "Returns",
      throws: "Throws",
      deprecated: "Deprecated",
      inheritedFrom: "Inherited from",
    },
  },
  fr: {
    name: "Français",
    tagline: "Framework TypeScript pour bots Discord.",
    menu: "Menu",
    skip: "Aller au contenu",
    onThisPage: "Sur cette page",
    markdown: "Voir en Markdown",
    untranslated: "Cette page n'est pas encore traduite.",
    preview: "Aperçu du design : ce contenu est fictif et ne décrit pas une API publiée.",
    sections: {
      guide: "Guide",
      modules: "Modules officiels",
      configuration: "Configuration",
      cli: "CLI",
      "reference/classes": "Classes",
      "reference/functions": "Fonctions",
      "reference/enums": "Enums",
      "reference/interfaces": "Interfaces",
      "reference/types": "Types",
      "reference/variables": "Variables",
    },
    guide: "Guide",
    search: "Rechercher",
    noResults: "Aucun résultat",
    reference: {
      title: "Référence de l'API",
      description: "Toutes les classes, fonctions, enums, interfaces, types et variables de Glyria.js.",
      contents: "Sommaire",
      constructors: "Constructeurs",
      properties: "Propriétés",
      methods: "Méthodes",
      events: "Événements",
      members: "Membres",
      source: "Source",
      example: "Exemple",
      returns: "Renvoie",
      throws: "Lève une erreur",
      deprecated: "Obsolète",
      inheritedFrom: "Hérité de",
    },
  },
}
