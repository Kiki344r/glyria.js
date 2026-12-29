import type { Site } from "./content.js"

/** `[label, path from the language folder, kind]` */
type Entry = [string, string, string]

/**
 * Data for `theme/search.js`. A script rather than JSON, so search also works
 * when the site is opened from disk.
 */
export const searchIndex = ({ pages }: Site) => {
  const entries = pages.flatMap((page): Entry[] => {
    const path = `${page.id}.html`
    if (!page.symbol) return [[page.title, path, "page"]]
    const { name, kind, properties, methods, events, members } = page.symbol
    const own = (
      items: { name: string; anchor: string; inheritedFrom?: string | null }[],
      label: string,
    ) =>
      items
        .filter((item) => !item.inheritedFrom)
        .map((item): Entry => [`${name}.${item.name}`, `${path}#${item.anchor}`, label])
    return [
      [name, path, kind],
      ...own(properties, "property"),
      ...own(methods, "method"),
      ...own(events, "event"),
      ...own(members, "member"),
    ]
  })
  return `window.searchIndex = ${JSON.stringify(entries)}\n`
}
