import type { GlyriaComponentType } from "../components/componentTypes.js"
import type { ComponentRoute } from "../components/glyriaComponent.js"

/** Parameters come after fixed parts, so that `ticket/new` wins over `ticket/:id`. */
const compare = (a: ComponentRoute, b: ComponentRoute): number => {
  for (const [index, segment] of a.pattern.segments.entries()) {
    const other = b.pattern.segments[index] ?? ""
    const difference = Number(segment.startsWith(":")) - Number(other.startsWith(":"))
    if (difference !== 0) return difference
  }
  return 0
}

/** Finds the component of a custom ID. */
export class ComponentRoutes {
  /** Components without parameters, found at once. */
  readonly #fixed = new Map<string, ComponentRoute>()
  readonly #patterns = new Map<GlyriaComponentType, ComponentRoute[]>()

  /** @throws When two components would receive the same custom IDs */
  constructor(routes: readonly ComponentRoute[]) {
    const shapes = new Map<string, ComponentRoute>()
    for (const route of routes) {
      const { type, pattern } = route
      const shape = `${type} ${pattern.shape}`
      const other = shapes.get(shape)
      if (other) {
        throw new TypeError(
          `Two components would receive the same clicks: ${other.name} and ${route.name}. Change one of the IDs.`,
        )
      }
      shapes.set(shape, route)
      if (pattern.fixed) this.#fixed.set(route.name, route)
      else this.#patterns.set(type, [...(this.#patterns.get(type) ?? []), route])
    }
    for (const patterns of this.#patterns.values()) patterns.sort(compare)
  }

  find(type: GlyriaComponentType, customId: string): ComponentRoute | undefined {
    return (
      this.#fixed.get(`${type} ${customId}`) ??
      this.#patterns.get(type)?.find(({ pattern }) => pattern.parse(customId))
    )
  }
}
