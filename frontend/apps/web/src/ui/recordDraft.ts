import type { AppErrorKind } from "@selah/core/application/result";

export type FieldOf<Fields> = keyof Fields & string;
export type Typed<Field extends string> = Readonly<Record<Field, string>>;

/** The change that a member types, based on the record as it was when the edit started. */
export interface Draft<Kept, Field extends string> {
  readonly record: Kept;
  readonly typed: Typed<Field>;
  /** Why each refused field was refused: `invalid` by the check of the fields, and any other reason by the server. */
  readonly refused: Readonly<Partial<Record<Field, AppErrorKind>>>;
  /** How many saves stopped at a field. */
  readonly rejections: number;
  /** Why the last save failed, when no field is the reason. */
  readonly failure: AppErrorKind | null;
}

export const sameTyped = <Field extends string>(
  left: Typed<Field>,
  right: Typed<Field>,
): boolean =>
  (Object.keys(left) as Field[]).every((name) => left[name] === right[name]);

/** An edit of a record that starts with the values that the record has. */
export const draftOf = <Kept, Field extends string>(
  record: Kept,
  typed: Typed<Field>,
): Draft<Kept, Field> => ({
  record,
  typed,
  refused: {} as Draft<Kept, Field>["refused"],
  rejections: 0,
  failure: null,
});

export const rejected = <Kept, Field extends string>(
  draft: Draft<Kept, Field>,
  fields: readonly Field[],
  reason: AppErrorKind,
): Draft<Kept, Field> => ({
  ...draft,
  refused: Object.fromEntries(fields.map((field) => [field, reason])) as Draft<
    Kept,
    Field
  >["refused"],
  rejections: draft.rejections + 1,
  failure: null,
});

/** The draft after a save that the server refused, because of one field or of the record. */
export const failed = <Kept, Field extends string>(
  draft: Draft<Kept, Field>,
  kind: AppErrorKind,
  field: Field | undefined,
): Draft<Kept, Field> =>
  field === undefined
    ? { ...draft, failure: kind }
    : rejected(draft, [field], kind);

export const withTyped = <Kept, Field extends string>(
  draft: Draft<Kept, Field>,
  name: Field,
  value: string,
): Draft<Kept, Field> => ({
  ...draft,
  typed: { ...draft.typed, [name]: value },
  refused: { ...draft.refused, [name]: undefined },
});
