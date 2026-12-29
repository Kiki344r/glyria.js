/** Number of letters to add, remove or replace to go from one word to the other. */
const distance = (from: string, to: string): number => {
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index)
  for (const [row, letter] of [...from].entries()) {
    const current = [row + 1]
    for (const [column, other] of [...to].entries()) {
      const replaced = previous[column]! + (letter === other ? 0 : 1)
      current.push(Math.min(replaced, previous[column + 1]! + 1, current[column]! + 1))
    }
    previous = current
  }
  return previous.at(-1)!
}

/** Finds the word that was probably meant, written as the end of a sentence. */
export const suggest = (word: string, known: readonly string[]): string => {
  const candidates = known
    .map((name) => ({ name, cost: distance(word.toLowerCase(), name.toLowerCase()) }))
    .filter(({ name, cost }) => cost <= Math.max(1, Math.floor(name.length / 3)))
    .sort((a, b) => a.cost - b.cost)
  return candidates[0] ? ` Did you mean \`${candidates[0].name}\`?` : ""
}
