import type { Encodable } from "@glyria/core"

/**
 * A component or an embed being built. `toJSON()` checks the limits of Discord and returns the data
 * to send, so it goes as is in `components`, `embeds` or `showModal()`.
 */
export interface MessageBuilder<Data> {
  /** @throws TypeError when a limit of Discord is not respected, with the way to fix it */
  toJSON(): Data
}

/** Makes a builder that checks and encodes its data when it is sent. */
export const builder = <Data>(toJSON: () => Data): MessageBuilder<Data> => ({ toJSON })

/** Data of a builder, or raw data as is. */
export const encode = <Data extends object>(value: Encodable<Data>): Data =>
  "toJSON" in value ? (value as MessageBuilder<Data>).toJSON() : value

/** `encode` for a list. */
export const encodeAll = <Data extends object>(values: readonly Encodable<Data>[]): Data[] =>
  values.map((value) => encode(value))

/**
 * Splits the arguments of a builder whose options come first and can be left out. Options are
 * neither a builder nor raw data, which has a `type`.
 */
export const splitOptions = <Options extends object, Child extends object>(
  args: readonly (Options | Child)[],
): { options: Partial<Options>; children: Child[] } => {
  const [first] = args
  if (first && !("toJSON" in first) && !("type" in first)) {
    return { options: first as Options, children: args.slice(1) as Child[] }
  }
  return { options: {}, children: args as Child[] }
}

/** Removes the fields that are not set. */
export const compact = <Data extends object>(data: {
  [Key in keyof Data]: Data[Key] | undefined
}): Data =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as Data
