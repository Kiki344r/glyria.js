import type { Encodable } from "@glyria/core"
import type { APIComponentInContainer, APIContainerComponent } from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"
import { builder, compact, encodeAll, splitOptions } from "../shared/builder.js"
import type { MessageBuilder } from "../shared/builder.js"
import { fail } from "../shared/checks.js"
import { toColor } from "../shared/color.js"
import type { ColorInput } from "../shared/color.js"

/** Options of {@link container}. */
export interface ContainerOptions {
  /** Color of the bar on the side, such as `"#5865F2"`. */
  accentColor?: ColorInput
  /** Blurs the container until it is clicked. */
  spoiler?: boolean
}

type ContainerChild = Encodable<APIComponentInContainer>

interface ContainerFunction {
  (...components: readonly ContainerChild[]): MessageBuilder<APIContainerComponent>
  (
    options: ContainerOptions,
    ...components: readonly ContainerChild[]
  ): MessageBuilder<APIContainerComponent>
}

/**
 * A box that groups components, like an embed. It cannot hold another container.
 * @example
 * import { actionRow, button, container, separator, textDisplay } from "@glyria/bot"
 *
 * await ctx.reply({
 *   components: [
 *     container(
 *       { accentColor: "#5865F2" },
 *       textDisplay("# Hello!"),
 *       separator({ spacing: "large" }),
 *       actionRow(button({ customId: "confirm", label: "Confirm", style: "success" })),
 *     ),
 *   ],
 * })
 */
export const container: ContainerFunction = (
  ...args: readonly (ContainerOptions | ContainerChild)[]
) =>
  builder(() => {
    const { options, children } = splitOptions<ContainerOptions, ContainerChild>(args)
    if (children.length === 0) fail("Container", "it is empty. Add at least one component.")
    return compact<APIContainerComponent>({
      type: ComponentType.Container,
      accent_color: toColor("Container", options.accentColor),
      spoiler: options.spoiler,
      components: encodeAll(children),
    })
  })
