import { useLingui } from "@lingui/react";
import type { AppErrorKind } from "@selah/core/application/result";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import {
  parseVersionFields,
  versionKinds,
  type TypedVersion,
  type VersionField,
  type VersionFields as Fields,
  type VersionOfWork,
} from "@selah/core/domain/version";
import { Option } from "@selah/ui/Option";
import { Select } from "@selah/ui/Select";
import { TextField, type TextFieldProps } from "@selah/ui/TextField";
import { errors, type Message } from "./errors";
import { LyricsFields, typedLyrics, type TypedSection } from "./LyricsFields";
import { versionKey, versionsKey } from "./queries";
import {
  invalidProse,
  RecordForm,
  type FieldState,
  type InputsProps,
  type RecordFormProps,
} from "./RecordForm";
import type { EditableRecord } from "./useRecordEdit";
import {
  kindNames,
  languageName,
  notFilledIn,
  versionLabels,
} from "./versionLabels";

export type TypedVersionForm = TypedVersion &
  Readonly<{ lyrics: readonly TypedSection[] }>;

/** The field that is the reason why the server refused a version. */
export const refusedVersionField = (
  kind: AppErrorKind,
): "catalogNumber" | undefined =>
  kind === "catalogNumberTaken" ? "catalogNumber" : undefined;

export const versionEdit: EditableRecord<
  VersionOfWork,
  Fields,
  TypedVersionForm
> = {
  fieldsOf: ({ version }) => version,
  typedOf: (version) => ({
    catalogNumber: version.catalogNumber.toString(),
    kind: version.kind,
    language: version.language ?? "",
    key: version.key ?? "",
    timeSignature: version.timeSignature ?? "",
    bpm: version.bpm?.toString() ?? "",
    copyright: version.copyright ?? "",
    lyrics: typedLyrics(version.lyrics),
  }),
  parse: parseVersionFields,
  refusedField: refusedVersionField,
  queryKey: ({ version }) => versionKey(version.id),
  listsKey: versionsKey,
};

/** The form of a version to add before the member types. */
export const blankVersion: TypedVersionForm = {
  catalogNumber: "",
  kind: undescribedVersion.kind,
  language: "",
  key: "",
  timeSignature: "",
  bpm: "",
  copyright: "",
  lyrics: [],
};

const messages = {
  stale: /*i18n*/ {
    id: "library.version.stale",
    message:
      "Someone changed this version, and your changes are not saved. Reload shows the latest content and discards your changes.",
  },
  nextNumber: /*i18n*/ {
    id: "library.version.nextNumber",
    message: "When it is blank, selah uses the highest number plus 1.",
  },
};

const code = { isMono: true, spellCheck: "false" } as const;

const textFields: Readonly<
  Record<
    Exclude<VersionField, "kind" | "language" | "lyrics">,
    Readonly<{
      error: Message;
      look: Pick<
        TextFieldProps,
        "isRequired" | "isMono" | "multiline" | "spellCheck"
      >;
    }>
  >
> = {
  catalogNumber: {
    error: /*i18n*/ {
      id: "library.version.invalidCatalogNumber",
      message: "Enter a whole number from 1 to 2,147,483,647.",
    },
    look: { ...code, isRequired: true },
  },
  key: {
    error: /*i18n*/ {
      id: "library.version.invalidKey",
      message: "Enter a key, such as C, Eb or F#m.",
    },
    look: code,
  },
  timeSignature: {
    error: /*i18n*/ {
      id: "library.version.invalidTimeSignature",
      message: "Enter a time signature, such as 4/4 or 6/8.",
    },
    look: code,
  },
  bpm: {
    error: /*i18n*/ {
      id: "library.version.invalidBpm",
      message: "Enter a whole number from 20 to 400.",
    },
    look: code,
  },
  copyright: { error: invalidProse, look: { multiline: true } },
};

const languages = ["zh-Hant", "nan", "hak", "zh-Hans", "en", "ja", "ko"];

// A Select has no option for an empty value.
const noLanguage = "none";

type SelectFieldProps = Readonly<{ field: FieldState; isDisabled: boolean }>;

function KindField({ field, isDisabled }: SelectFieldProps) {
  const { _ } = useLingui();
  return (
    <Select
      {...field}
      label={_(versionLabels.kind)}
      isDisabled={isDisabled}
      onChange={(kind) => field.onChange(String(kind))}
    >
      {versionKinds.map((kind) => (
        <Option key={kind} id={kind}>
          {_(kindNames[kind])}
        </Option>
      ))}
    </Select>
  );
}

function LanguageField({
  field,
  saved,
  isDisabled,
}: SelectFieldProps & Readonly<{ saved: string | null }>) {
  const { _, i18n } = useLingui();
  const offered = new Set([...languages, ...(saved === null ? [] : [saved])]);
  return (
    <Select
      {...field}
      label={_(versionLabels.language)}
      isDisabled={isDisabled}
      value={field.value || noLanguage}
      onChange={(tag) => field.onChange(tag === noLanguage ? "" : String(tag))}
    >
      <>
        <Option id={noLanguage}>{_(notFilledIn)}</Option>
        {[...offered].map((tag) => (
          <Option key={tag} id={tag}>
            {languageName(tag, i18n)}
          </Option>
        ))}
      </>
    </Select>
  );
}

/** The fields of a version. */
export function VersionInputs({
  field,
  isSaving,
  savedLanguage = null,
  isNew = false,
}: InputsProps<TypedVersionForm> &
  Readonly<{
    /** The language that the version has, which the list may lack. */
    savedLanguage?: string | null;
    /** True for a version that the server can give a catalog number. */
    isNew?: boolean;
  }>) {
  const { _ } = useLingui();
  const text = (name: keyof typeof textFields) => (
    <TextField
      {...textFields[name].look}
      {...field(name, textFields[name].error)}
      label={_(versionLabels[name])}
      isReadOnly={isSaving}
    />
  );
  return (
    <>
      {isNew ? (
        <TextField
          {...code}
          {...field("catalogNumber", textFields.catalogNumber.error)}
          label={_(versionLabels.catalogNumber)}
          description={_(messages.nextNumber)}
          isReadOnly={isSaving}
        />
      ) : (
        text("catalogNumber")
      )}
      <KindField field={field("kind", errors.invalid)} isDisabled={isSaving} />
      <LanguageField
        field={field("language", errors.invalid)}
        saved={savedLanguage}
        isDisabled={isSaving}
      />
      {text("key")}
      {text("timeSignature")}
      {text("bpm")}
      {text("copyright")}
      <LyricsFields
        field={field("lyrics", errors.invalid)}
        isSaving={isSaving}
      />
    </>
  );
}

/** The form that edits a version. */
export function VersionFields({
  isSaving,
  ...form
}: RecordFormProps<VersionOfWork, TypedVersionForm>) {
  return (
    <RecordForm {...form} stale={messages.stale}>
      {(field) => (
        <VersionInputs
          field={field}
          isSaving={isSaving}
          savedLanguage={form.draft.record.version.language}
        />
      )}
    </RecordForm>
  );
}
