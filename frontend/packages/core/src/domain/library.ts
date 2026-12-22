export interface MusicWorkSummary {
  readonly id: string;
  readonly title: string;
  readonly versionCount: number;
  readonly revision: number;
}

/** What members write about a music work. Each field besides the title may be absent. */
export interface MusicWorkFields {
  readonly title: string;
  readonly subtitle: string | null;
  readonly year: number | null;
  readonly background: string | null;
  readonly interpretation: string | null;
}

export type MusicWorkField = keyof MusicWorkFields;

/** A music work with its details. */
export interface MusicWork extends MusicWorkSummary, MusicWorkFields {}

const lineMaxCharacters = 200;
const proseMaxCharacters = 10_000;

const isLine = (text: string): boolean =>
  Array.from(text).length <= lineMaxCharacters && !/\p{Cc}/u.test(text);

const isProse = (text: string): boolean =>
  Array.from(text).length <= proseMaxCharacters &&
  !/\p{Cc}/u.test(text.replaceAll("\n", ""));

const isYear = (text: string): boolean =>
  /^\d{1,4}$/.test(text) && Number(text) > 0;

const accepts: Readonly<Record<MusicWorkField, (text: string) => boolean>> = {
  title: (text) => text !== "" && isLine(text),
  subtitle: isLine,
  year: (text) => text === "" || isYear(text),
  background: isProse,
  interpretation: isProse,
};

const fieldsInOrder: readonly MusicWorkField[] = [
  "title",
  "subtitle",
  "year",
  "background",
  "interpretation",
];

const cleaned = (text: string): string =>
  text
    .replaceAll("\r\n", "\n")
    // The server refuses a tab, which pasted text can hold.
    .replaceAll("\t", " ")
    .normalize("NFC")
    .trim();

/** Checks what a member typed by the rules of the server. A blank field besides the title becomes `null`. */
export const parseMusicWorkFields = (
  typed: Readonly<Record<MusicWorkField, string>>,
):
  | { readonly ok: true; readonly value: MusicWorkFields }
  | { readonly ok: false; readonly invalid: readonly MusicWorkField[] } => {
  const invalid = fieldsInOrder.filter(
    (field) => !accepts[field](cleaned(typed[field])),
  );
  if (invalid.length > 0) return { ok: false, invalid };
  return {
    ok: true,
    value: {
      title: cleaned(typed.title),
      subtitle: cleaned(typed.subtitle) || null,
      year: Number(cleaned(typed.year)) || null,
      background: cleaned(typed.background) || null,
      interpretation: cleaned(typed.interpretation) || null,
    },
  };
};

/** The fields whose value differs from the work. A server without the other fields still accepts the change. */
export const changedFields = (
  work: MusicWorkFields,
  value: MusicWorkFields,
): Partial<MusicWorkFields> =>
  Object.fromEntries(
    fieldsInOrder
      .filter((field) => value[field] !== work[field])
      .map((field) => [field, value[field]]),
  );
