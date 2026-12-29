import type { APIEmbed } from "discord-api-types/v10"
import { ComponentType } from "discord-api-types/v10"

/** Fields of a component that hold other components, or that must be unique. */
interface Node {
  type?: number
  id?: number
  custom_id?: string
  content?: string
  components?: readonly object[]
  component?: object
  accessory?: object
  items?: readonly { components?: readonly object[] }[]
  groups?: readonly { components: readonly object[] }[]
}

/** Characters as Discord counts them: an emoji is one, not two. */
const lengthOf = (text: string): number => [...text].length

const fail = (element: string, problem: string): never => {
  throw new TypeError(`${element}: ${problem}`)
}

/**
 * Checks what Discord requires of all the components of a message or a modal together: unique
 * `customId` and `id`, and 4,000 characters of text displays at most. Messages sent by Glyria are
 * already checked. Components of a type unknown to this version are left to Discord.
 * @param element - Name given in errors, such as `Message`
 * @param components - Top-level components, as sent to Discord
 * @returns How many components there are, nested ones included
 * @throws TypeError when a limit is not respected, with the way to fix it
 * @internal
 */
export const checkComponents = (element: string, components: readonly object[]): number => {
  const customIds = new Set<string>()
  const ids = new Set<number>()
  let count = 0
  let text = 0
  const visit = (node: Node): void => {
    if (ComponentType[node.type ?? 0] === undefined) return
    count++
    const { custom_id: customId, id, content } = node
    if (customId !== undefined) {
      if (customIds.has(customId)) {
        fail(element, `two components have the customId "${customId}". Give each one its own.`)
      }
      customIds.add(customId)
    }
    // Discord replaces 0 by an ID of its own.
    if (id) {
      if (ids.has(id)) fail(element, `two components have the id ${id}. Give each one its own.`)
      ids.add(id)
    }
    if (content) text += lengthOf(content)
    node.components?.forEach(visit)
    if (node.component) visit(node.component)
    if (node.accessory) visit(node.accessory)
    // Items and groups are not components, what they hold is.
    for (const item of node.items ?? []) item.components?.forEach(visit)
    for (const group of node.groups ?? []) group.components.forEach(visit)
  }
  components.forEach(visit)
  if (text > 4000) {
    fail(element, `its text displays have ${text} characters, the limit is 4000. Shorten them.`)
  }
  return count
}

export const checkContent = (content: string | null | undefined): void => {
  // Counting the characters is only needed for a long text.
  if (!content || content.length <= 2000) return
  const length = lengthOf(content)
  if (length > 2000) {
    fail("Message", `\`content\` has ${length} characters, the limit is 2000. Shorten or split it.`)
  }
}

/** Checks the number of embeds, and the characters they share. Discord ignores outer spaces. */
export const checkEmbeds = (embeds: readonly APIEmbed[]): void => {
  if (embeds.length > 10) {
    fail("Message", `it has ${embeds.length} embeds, the limit is 10. Remove some.`)
  }
  let total = 0
  for (const { title, description, footer, author, fields = [] } of embeds) {
    const texts = [title, description, footer?.text, author?.name]
    for (const field of fields) texts.push(field.name, field.value)
    for (const text of texts) total += lengthOf(text?.trim() ?? "")
  }
  if (total > 6000) {
    fail(
      "Message",
      `its embeds have ${total} characters together, the limit is 6000. Shorten them.`,
    )
  }
}

/**
 * Checks the components of a message.
 * @param isV2 - Whether it is made of components, which allows 40 of them
 * @param isClassic - Whether it surely is not, which allows 5 action rows
 */
export const checkMessageComponents = (
  components: readonly object[],
  isV2: boolean,
  isClassic: boolean,
): void => {
  const count = checkComponents("Message", components)
  if (isV2 && count > 40) {
    fail("Message", `it has ${count} components, nested ones included, the limit is 40.`)
  }
  if (isClassic && components.length > 5) {
    fail("Message", `it has ${components.length} action rows, the limit is 5. Remove some.`)
  }
}
