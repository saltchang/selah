import type { AppErrorKind } from "@selah/core/application/result";

export type FieldOf<Fields> = keyof Fields & string;

/** The change that a member types, based on the record as it was when the edit started. */
export interface Draft<Kept, Typed extends object> {
  readonly record: Kept;
  readonly typed: Typed;
  /** Why each refused field was refused: `invalid` by the check of the fields, and any other reason by the server. */
  readonly refused: Readonly<Partial<Record<FieldOf<Typed>, AppErrorKind>>>;
  /** How many saves stopped at a field. */
  readonly rejections: number;
  /** Why the last save failed, when no field is the reason. */
  readonly failure: AppErrorKind | null;
}

/** An edit of a record that starts with the values that the record has. */
export const draftOf = <Kept, Typed extends object>(
  record: Kept,
  typed: Typed,
): Draft<Kept, Typed> => ({
  record,
  typed,
  refused: {} as Draft<Kept, Typed>["refused"],
  rejections: 0,
  failure: null,
});

export const rejected = <
  Kept,
  Typed extends object,
  Field extends FieldOf<Typed>,
>(
  draft: Draft<Kept, Typed>,
  fields: readonly Field[],
  reason: AppErrorKind,
): Draft<Kept, Typed> => ({
  ...draft,
  refused: Object.fromEntries(fields.map((field) => [field, reason])) as Draft<
    Kept,
    Typed
  >["refused"],
  rejections: draft.rejections + 1,
  failure: null,
});

/** The draft after a save that the server refused, because of one field or of the record. */
export const failed = <
  Kept,
  Typed extends object,
  Field extends FieldOf<Typed>,
>(
  draft: Draft<Kept, Typed>,
  kind: AppErrorKind,
  field: Field | undefined,
): Draft<Kept, Typed> =>
  field === undefined
    ? { ...draft, failure: kind }
    : rejected(draft, [field], kind);

export const withTyped = <
  Kept,
  Typed extends object,
  Field extends FieldOf<Typed>,
>(
  draft: Draft<Kept, Typed>,
  name: Field,
  value: Typed[Field],
): Draft<Kept, Typed> => ({
  ...draft,
  typed: { ...draft.typed, [name]: value },
  refused: { ...draft.refused, [name]: undefined },
});
