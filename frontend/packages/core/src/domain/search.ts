import type { MusicWork } from "./library";
import type { Version } from "./version";

export type VersionHit = Readonly<
  Pick<Version, "id" | "catalogNumber" | "kind" | "language" | "key"> & {
    /** The lyrics around the first match, or `null` when the lyrics do not have the text. */
    lyricsExcerpt: string | null;
  }
>;

/** A music work that a search found, with the versions to show under it. */
export interface SearchHit {
  readonly work: Readonly<Pick<MusicWork, "id" | "title" | "subtitle">>;
  readonly versions: readonly VersionHit[];
}

const searchTextMaxCharacters = 200;

/** Whether the server accepts the length of a text to search for. */
export const isSearchable = (text: string): boolean =>
  Array.from(text.trim()).length <= searchTextMaxCharacters;

/**
 * How many of the first hits match by a title, a subtitle or a number. After them, the server lists the hits that
 * only credit a person whose name matches, and then those with matching lyrics.
 */
export const countNamed = (
  hits: readonly SearchHit[],
  text: string,
): number => {
  const sought = text.trim().toLowerCase();
  // shortcut: the server matches a Latin word only from its start, so a credited work with the text inside a word counts
  // too; have the server send how each hit matches when that order matters.
  const first = hits.findIndex(
    ({ work, versions }) =>
      ![work.title, work.subtitle ?? ""].some((name) =>
        name.toLowerCase().includes(sought),
      ) &&
      !versions.some(({ catalogNumber }) =>
        String(catalogNumber).startsWith(sought),
      ),
  );
  return first === -1 ? hits.length : first;
};

/** The versions of a hit by their language, in the order in which each language first appears. */
export const versionsByLanguage = (
  versions: readonly VersionHit[],
): readonly {
  readonly language: string | null;
  readonly versions: readonly VersionHit[];
}[] =>
  [...new Set(versions.map(({ language }) => language))].map((language) => ({
    language,
    versions: versions.filter((version) => version.language === language),
  }));
