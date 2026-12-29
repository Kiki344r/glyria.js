/** Copies a value the way a socket does: only what JSON can carry survives. */
export const copyThroughJson = <Value>(value: Value): Value =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as Value)
