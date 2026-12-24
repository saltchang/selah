import { cleaned, isLine, isProse } from "./fields";
import type { NewVersion } from "./version";

export interface MusicWorkSummary {
  readonly id: string;
  readonly title: string;
  readonly versionCount: number;
  readonly revision: number;
}

/** What names a music work and opens it. */
export type MusicWorkName = Readonly<Pick<MusicWorkSummary, "id" | "title">>;

/** What members write about a music work. Each field besides the title may be absent. */
export interface MusicWorkFields {
  readonly title: string;
  readonly subtitle: string | null;
  readonly year: number | null;
  readonly background: string | null;
  readonly interpretation: string | null;
}

export type MusicWorkField = keyof MusicWorkFields;

/** What editors write about a music work that they add with its first version. */
export interface NewMusicWork extends MusicWorkFields {
  readonly version: NewVersion;
}

/** A music work with its details. */
export interface MusicWork extends MusicWorkSummary, MusicWorkFields {}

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

/** The works whose whole title is the one that an editor typed, without regard to case. */
export const worksTitled = <Work extends Readonly<{ title: string }>>(
  works: readonly Work[],
  typed: string,
): readonly Work[] => {
  const sought = cleaned(typed).toLowerCase();
  return works.filter(({ title }) => title.toLowerCase() === sought);
};
