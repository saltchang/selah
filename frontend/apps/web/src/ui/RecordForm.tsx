import { useLingui } from "@lingui/react";
import type { AppErrorKind } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { useEffect, useRef, type ReactElement } from "react";
import { errors, type Message } from "./errors";
import { withTyped, type Draft } from "./recordDraft";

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
}: Readonly<{ kind: AppErrorKind; stale: Message; onReload: () => void }>) {
  const { _ } = useLingui();
  if (kind !== "conflict")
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
export type RecordFormProps<Kept, Field extends string> = Readonly<{
  draft: Draft<Kept, Field>;
  /** Locks the fields, so the save holds everything that the member typed. */
  isSaving: boolean;
  onChange: (change: (draft: Draft<Kept, Field>) => Draft<Kept, Field>) => void;
  onReload: () => void;
}>;

/** The value of one field, and why it was refused. */
export interface FieldState {
  readonly name: string;
  readonly value: string;
  readonly isInvalid: boolean;
  readonly errorMessage: string;
  readonly onChange: (value: string) => void;
}

/** The form of a record's fields, which `children` draws. The screen saves the draft. */
export function RecordForm<Kept, Field extends string>({
  draft,
  onChange,
  onReload,
  stale,
  children,
}: Omit<RecordFormProps<Kept, Field>, "isSaving"> &
  Readonly<{
    /** What happened when someone else changed the record first. */
    stale: Message;
    children: (
      field: (name: Field, invalid: Message) => FieldState,
    ) => Readonly<ReactElement>;
  }>) {
  const { _ } = useLingui();
  const form = useRef<HTMLDivElement>(null);
  const { typed, refused, rejections, failure } = draft;
  useEffect(() => {
    // The button that started the edit is gone, so the focus moves to the first field.
    const target = rejections === 0 ? "input" : '[aria-invalid="true"]';
    form.current?.querySelector<HTMLElement>(target)?.focus();
  }, [rejections]);
  const reason = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reason.current?.focus();
  }, [failure]);
  const field = (name: Field, invalid: Message): FieldState => {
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
    <div ref={form} className="p-6">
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
