import { useLingui } from "@lingui/react";
import type { AppErrorKind } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { useEffect, useRef, type ReactElement } from "react";
import { errors, type Message } from "./errors";
import { withTyped, type Draft, type FieldOf } from "./recordDraft";

const messages = {
  reload: /*i18n*/ {
    id: "library.updateMusicWork.reload",
    message: "Reload",
  },
};

export const invalidProse: Message = /*i18n*/ {
  id: "library.musicWork.invalidProse",
  message: "Enter at most 10,000 characters.",
};

function Failure({
  kind,
  stale,
  onReload,
}: Readonly<{
  kind: AppErrorKind;
  stale: Message | undefined;
  onReload: (() => void) | undefined;
}>) {
  const { _ } = useLingui();
  if (kind !== "conflict" || stale === undefined || onReload === undefined)
    return <Banner tone="danger">{_(errors[kind])}</Banner>;
  return (
    <Banner tone="danger">
      <div className="flex flex-col items-start gap-3">
        <p>{_(stale)}</p>
        <Button variant="secondary" onPress={onReload}>
          {_(messages.reload)}
        </Button>
      </div>
    </Banner>
  );
}

/** What a form needs to edit the draft of a record. */
export type RecordFormProps<Kept, Typed extends object> = Readonly<{
  draft: Draft<Kept, Typed>;
  /** Locks the fields, so the save holds everything that the member typed. */
  isSaving: boolean;
  onChange: (change: (draft: Draft<Kept, Typed>) => Draft<Kept, Typed>) => void;
  onReload: () => void;
}>;

/** The value of one field, and why it was refused. */
export interface FieldState<Value = string> {
  readonly name: string;
  readonly value: Value;
  readonly isInvalid: boolean;
  readonly errorMessage: string;
  // The type of a method, so the reader of a form with more fields also serves a group of them.
  readonly onChange: { change(this: void, value: Value): void }["change"];
}

/** The state of the field with the name, and the message that shows when the check of the fields refuses it. */
export type FieldReader<Typed extends object> = <Field extends FieldOf<Typed>>(
  name: Field,
  invalid: Message,
) => FieldState<Typed[Field]>;

/** What a group of fields needs to draw them in the form of an edit or of a new record. */
export type InputsProps<Typed extends object> = Readonly<{
  field: FieldReader<Typed>;
  isSaving: boolean;
}>;

/** The form of a record's fields, which `children` draws. The screen saves the draft. */
export function RecordForm<Kept, Typed extends object>({
  draft,
  onChange,
  onReload,
  stale,
  isPage = false,
  children,
}: Pick<RecordFormProps<Kept, Typed>, "draft" | "onChange"> &
  Readonly<{
    /** Absent for a new record, which nobody else can change. */
    onReload?: () => void;
    /** What happened when someone else changed the record first. */
    stale?: Message;
    /** True where the page starts with the form, so the page has the padding and its heading takes the focus. */
    isPage?: boolean;
    children: (field: FieldReader<Typed>) => Readonly<ReactElement>;
  }>) {
  const { _ } = useLingui();
  const form = useRef<HTMLDivElement>(null);
  const { typed, refused, rejections, failure } = draft;
  useEffect(() => {
    if (isPage && rejections === 0) return;
    // The button that started the edit is gone, so the focus moves to the first field.
    const target = rejections === 0 ? "input" : '[aria-invalid="true"]';
    form.current?.querySelector<HTMLElement>(target)?.focus();
  }, [isPage, rejections]);
  const reason = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reason.current?.focus();
  }, [failure]);
  const field = <Field extends FieldOf<Typed>>(
    name: Field,
    invalid: Message,
  ): FieldState<Typed[Field]> => {
    const why = refused[name];
    return {
      name,
      value: typed[name],
      isInvalid: why !== undefined,
      errorMessage: _(
        why === undefined || why === "invalid" ? invalid : errors[why],
      ),
      onChange: (value) => onChange((latest) => withTyped(latest, name, value)),
    };
  };

  return (
    <div ref={form} className={isPage ? undefined : "p-6"}>
      <Form validationBehavior="aria">
        {failure === null ? null : (
          <div
            ref={reason}
            tabIndex={-1}
            className="outline-offset-2 outline-focus focus-visible:outline-2"
          >
            <Failure kind={failure} stale={stale} onReload={onReload} />
          </div>
        )}
        {children(field)}
      </Form>
    </div>
  );
}
