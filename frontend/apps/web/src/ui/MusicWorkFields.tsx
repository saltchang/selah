import { useLingui } from "@lingui/react";
import {
  parseMusicWorkFields,
  type MusicWork,
  type MusicWorkField,
  type MusicWorkFields as Fields,
} from "@selah/core/domain/library";
import { TextField, type TextFieldProps } from "@selah/ui/TextField";
import { Fragment, type ReactElement } from "react";
import type { Message } from "./errors";
import { fieldLabels, invalidTitle } from "./musicWorkLabels";
import { musicWorkKey, musicWorksKey } from "./queries";
import {
  invalidProse,
  RecordForm,
  type InputsProps,
  type RecordFormProps,
} from "./RecordForm";
import type { EditableRecord } from "./useRecordEdit";

export type TypedMusicWork = Readonly<Record<MusicWorkField, string>>;

export const musicWorkEdit: EditableRecord<MusicWork, Fields, TypedMusicWork> =
  {
    fieldsOf: (work) => work,
    typedOf: (work) => ({
      title: work.title,
      subtitle: work.subtitle ?? "",
      year: work.year?.toString() ?? "",
      background: work.background ?? "",
      interpretation: work.interpretation ?? "",
    }),
    parse: parseMusicWorkFields,
    queryKey: ({ id }) => musicWorkKey(id),
    listsKey: musicWorksKey,
  };

const messages = {
  stale: /*i18n*/ {
    id: "library.updateMusicWork.stale",
    message:
      "Someone changed this work, and your changes are not saved. Reload shows the latest content and discards your changes.",
  },
  paragraphs: /*i18n*/ {
    id: "library.musicWork.paragraphs",
    message: "Leave a blank line between paragraphs.",
  },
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

/** The five fields of a work. */
export function MusicWorkInputs({
  field,
  isSaving,
  underTitle = null,
}: InputsProps<TypedMusicWork> &
  Readonly<{ underTitle?: Readonly<ReactElement> | null }>) {
  const { _ } = useLingui();
  return (
    <>
      {fields.map(({ name, error, description, look }) => (
        <Fragment key={name}>
          <TextField
            {...look}
            {...field(name, error)}
            label={_(fieldLabels[name])}
            description={description && _(description)}
            isReadOnly={isSaving}
          />
          {name === "title" ? underTitle : null}
        </Fragment>
      ))}
    </>
  );
}

/** The form that edits a work. */
export function MusicWorkFields({
  isSaving,
  ...form
}: RecordFormProps<MusicWork, TypedMusicWork>) {
  return (
    <RecordForm {...form} stale={messages.stale}>
      {(field) => <MusicWorkInputs field={field} isSaving={isSaving} />}
    </RecordForm>
  );
}
