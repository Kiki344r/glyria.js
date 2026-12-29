import type { ModalFields } from "../../components/componentTypes.js"

/** Only exists in the types. */
declare const fields: unique symbol

/**
 * What a builder adds to `ctx.fields`, known by TypeScript only.
 * @typeParam Fields - Type of each field, by `customId`
 */
export interface ModalFieldBuilder<Fields extends ModalFields> {
  /** @internal */
  readonly [fields]?: Fields
}

/** Fields of a builder. Raw data has none that TypeScript knows. */
export type FieldsOf<Builder> = Builder extends { readonly [fields]?: infer Fields }
  ? Fields extends ModalFields
    ? Fields
    : Record<never, never>
  : Record<never, never>

/** Fields of all the builders of a list, given as a union. */
export type FieldsOfAll<Builder> = MergeFields<Builder extends unknown ? FieldsOf<Builder> : never>

type MergeFields<Fields> = {
  readonly [Name in Fields extends unknown ? keyof Fields : never]: Fields extends {
    readonly [Key in Name]: infer Type
  }
    ? Type
    : never
}
