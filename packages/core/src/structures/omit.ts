/** Copies an object without some of its fields. */
export const omit = <Value extends object, Key extends PropertyKey>(
  value: Value,
  keys: readonly Key[],
): Omit<Value, Key> => {
  const copy: Partial<Record<PropertyKey, unknown>> = { ...value }
  for (const key of keys) delete copy[key]
  return copy as Omit<Value, Key>
}
