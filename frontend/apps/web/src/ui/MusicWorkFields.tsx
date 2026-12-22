import { useLingui } from "@lingui/react";
import type { AppErrorKind } from "@selah/core/application/result";
import type {
  MusicWork,
  MusicWorkField,
  MusicWorkFields as Fields,
} from "@selah/core/domain/library";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { TextField, type TextFieldProps } from "@selah/ui/TextField";
import { useEffect, useRef } from "react";
import { errors, type Message } from "./errors";
import { fieldLabels, invalidTitle } from "./musicWorkLabels";

type Typed = Readonly<Record<MusicWorkField, string>>;

/** The change that a member types, based on the work as it was when the edit started. */
export interface Draft {
  readonly work: MusicWork;
  readonly typed: Typed;
  readonly invalid: readonly MusicWorkField[];
  /** How many saves the check of the fields stopped. */
  readonly rejections: number;
  readonly failure: AppErrorKind | null;
}

const typedOf = (work: Fields): Typed => ({
  title: work.title,
  subtitle: work.subtitle ?? "",
  year: work.year?.toString() ?? "",
  background: work.background ?? "",
  interpretation: work.interpretation ?? "",
});

export const draftOf = (work: MusicWork): Draft => ({
  work,
  typed: typedOf(work),
  invalid: [],
  rejections: 0,
  failure: null,
});

export const hasChanges = ({ work, typed }: Draft): boolean => {
  const saved = typedOf(work);
  return fields.some(({ name }) => typed[name] !== saved[name]);
};

export const rejected = (
  draft: Draft,
  invalid: readonly MusicWorkField[],
): Draft => ({
  ...draft,
  invalid,
  rejections: draft.rejections + 1,
  failure: null,
});

const withTyped = (
  draft: Draft,
  name: MusicWorkField,
  value: string,
): Draft => ({
  ...draft,
  typed: { ...draft.typed, [name]: value },
  invalid: draft.invalid.filter((field) => field !== name),
});

const messages = {
  stale: /*i18n*/ {
    id: "library.updateMusicWork.stale",
    message:
      "Someone changed this work, and your changes are not saved. Reload shows the latest content and discards your changes.",
  },
  reload: /*i18n*/ {
    id: "library.updateMusicWork.reload",
    message: "Reload",
  },
  paragraphs: /*i18n*/ {
    id: "library.musicWork.paragraphs",
    message: "Leave a blank line between paragraphs.",
  },
};

const invalidProse: Message = /*i18n*/ {
  id: "library.musicWork.invalidProse",
  message: "Enter at most 10,000 characters.",
};

const fields: readonly Readonly<{
  name: MusicWorkField;
  error: Message;
  description?: Message;
  look?: Pick<
    TextFieldProps,
    "variant" | "isRequired" | "isMono" | "multiline"
  >;
}>[] = [
  {
    name: "title",
    error: invalidTitle,
    look: { variant: "title", isRequired: true },
  },
  {
    name: "subtitle",
    error: /*i18n*/ {
      id: "library.musicWork.invalidSubtitle",
      message: "Enter a subtitle of at most 200 characters.",
    },
  },
  {
    name: "year",
    error: /*i18n*/ {
      id: "library.musicWork.invalidYear",
      message: "Enter a whole number from 1 to 9999.",
    },
    look: { isMono: true },
  },
  {
    name: "background",
    error: invalidProse,
    description: messages.paragraphs,
    look: { multiline: true },
  },
  { name: "interpretation", error: invalidProse, look: { multiline: true } },
];

function Failure({
  kind,
  onReload,
}: Readonly<{ kind: AppErrorKind; onReload: () => void }>) {
  const { _ } = useLingui();
  if (kind !== "conflict")
    return <Banner tone="danger">{_(errors[kind])}</Banner>;
  return (
    <Banner tone="danger">
      <div className="flex flex-col items-start gap-3">
        <p>{_(messages.stale)}</p>
        <Button variant="secondary" onPress={onReload}>
          {_(messages.reload)}
        </Button>
      </div>
    </Banner>
  );
}

/** The form of the five fields. The screen saves the draft. */
export function MusicWorkFields({
  draft,
  isSaving,
  onChange,
  onReload,
}: Readonly<{
  draft: Draft;
  /** Locks the fields, so the save holds everything that the member typed. */
  isSaving: boolean;
  onChange: (change: (draft: Draft) => Draft) => void;
  onReload: () => void;
}>) {
  const { _ } = useLingui();
  const form = useRef<HTMLDivElement>(null);
  const { typed, invalid, rejections, failure } = draft;
  useEffect(() => {
    // The button that started the edit is gone, so the focus moves to the first field.
    const target = rejections === 0 ? "input" : '[aria-invalid="true"]';
    form.current?.querySelector<HTMLElement>(target)?.focus();
  }, [rejections]);
  const reason = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reason.current?.focus();
  }, [failure]);

  return (
    <div ref={form} className="p-6">
      <Form validationBehavior="aria">
        {failure === null ? null : (
          <div
            ref={reason}
            tabIndex={-1}
            className="outline-offset-2 outline-focus focus-visible:outline-2"
          >
            <Failure kind={failure} onReload={onReload} />
          </div>
        )}
        <>
          {fields.map(({ name, error, description, look }) => (
            <TextField
              key={name}
              {...look}
              name={name}
              label={_(fieldLabels[name])}
              description={description && _(description)}
              value={typed[name]}
              isReadOnly={isSaving}
              onChange={(value) =>
                onChange((latest) => withTyped(latest, name, value))
              }
              isInvalid={invalid.includes(name)}
              errorMessage={_(error)}
            />
          ))}
        </>
      </Form>
    </div>
  );
}
