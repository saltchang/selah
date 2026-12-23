import { cleaned, isProse } from "./fields";

export const sectionKinds = [
  "verse",
  "chorus",
  "bridge",
  "tag",
  "intro",
] as const;

/** The part that a section has in a song. */
export type SectionKind = (typeof sectionKinds)[number];

/** A part of the lyrics of a version, such as a verse. */
export interface LyricSection {
  readonly kind: SectionKind;
  /** The short name of the section, such as `V1` or `C`. */
  readonly label: string;
  readonly text: string;
}

export const labelMaxCharacters = 20;
export const maxSections = 50;
const lyricsMaxCharacters = 10_000;

const charactersOf = (text: string): number => Array.from(text).length;

export const cleanedSection = ({
  kind,
  label,
  text,
}: LyricSection): LyricSection => ({
  kind,
  label: cleaned(label),
  text: cleaned(text),
});

export const isSectionLabel = (label: string): boolean => {
  const characters = charactersOf(cleaned(label));
  return (
    characters >= 1 &&
    characters <= labelMaxCharacters &&
    !/\p{Cc}/u.test(cleaned(label))
  );
};

export const isSectionText = (text: string): boolean =>
  cleaned(text) !== "" && isProse(cleaned(text));

/** Whether the server accepts the number of the sections and the length of their texts together. */
export const areWithinLimits = (sections: readonly LyricSection[]): boolean =>
  sections.length <= maxSections &&
  sections.reduce((sum, { text }) => sum + charactersOf(cleaned(text)), 0) <=
    lyricsMaxCharacters;

export const areLyrics = (sections: readonly LyricSection[]): boolean =>
  areWithinLimits(sections) &&
  sections.every(
    ({ label, text }) => isSectionLabel(label) && isSectionText(text),
  );
