import type { MusicWork } from "./library";
import type { Theme } from "./link";
import type { PersonSummary } from "./person";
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

/** What the search box suggests for a text: the first matches of each kind. */
export interface Suggested {
  readonly works: readonly Readonly<
    Pick<MusicWork, "id" | "title" | "subtitle"> & {
      /** The catalog number that matches, or `null` when the title or the subtitle matches. */
      catalogNumber: number | null;
    }
  >[];
  readonly people: readonly PersonSummary[];
  readonly themes: readonly Theme[];
  readonly lyrics: readonly Readonly<
    Pick<Version, "catalogNumber" | "language"> & {
      versionId: string;
      /** The title of the version's music work. */
      title: string;
      excerpt: string;
    }
  >[];
}

export const resultTypes = ["work", "person", "theme", "lyrics"] as const;

/** What a member can limit the results to. `work` leaves out the works that only their lyrics match. */
export type ResultType = (typeof resultTypes)[number];

/** The beats per minute that a version may have. Without an end, `null` stands for it. */
export type BpmRange = Readonly<{ min: number | null; max: number | null }>;

export const listFilters = [
  "keys",
  "timeSignatures",
  "languages",
  "themes",
  "scoreTypes",
] as const;

/** A filter that accepts any of its values, and everything without a value. */
export type ListFilter = (typeof listFilters)[number];

/** The conditions that narrow the results. The server checks the values, which may come from a URL. */
export type SearchFilters = Readonly<Record<ListFilter, readonly string[]>> &
  Readonly<{ bpm: BpmRange | null }>;

export type SearchQuery = Readonly<{
  /** Empty when the filters alone find the works. */
  text: string;
  /** The only type of result to show, or `null` for all of them. */
  type: ResultType | null;
  filters: SearchFilters;
}>;

type BpmBounds = Readonly<{ min: number; max: number }>;

/** The values that the library has, which a member can filter by. */
export type FilterOptions = Readonly<Record<ListFilter, readonly string[]>> &
  Readonly<{
    /** `null` when no version has beats per minute. */
    bpm: BpmBounds | null;
  }>;

export const noFilters: SearchFilters = {
  keys: [],
  timeSignatures: [],
  languages: [],
  themes: [],
  scoreTypes: [],
  bpm: null,
};

/** The search for a text alone. */
export const searchFor = (text: string): SearchQuery => ({
  text,
  type: null,
  filters: noFilters,
});

/** How many of the filters have a value. */
export const countFilters = (filters: SearchFilters): number =>
  listFilters.filter((name) => filters[name].length > 0).length +
  (filters.bpm === null ? 0 : 1);

/** Whether the query has something to search for. */
export const canSearch = ({ text, filters }: SearchQuery): boolean =>
  text !== "" || countFilters(filters) > 0;

/** The ends of the scale to pick beats per minute from: tens around those of the library and those already picked. */
export const bpmScale = (
  library: BpmBounds | null,
  picked: BpmRange | null,
): BpmBounds | null => {
  const ends = [library?.min, library?.max, picked?.min, picked?.max].filter(
    (end) => typeof end === "number",
  );
  if (ends.length === 0) return null;
  const min = Math.floor(Math.min(...ends) / 10) * 10;
  return {
    min,
    max: Math.max(Math.ceil(Math.max(...ends) / 10) * 10, min + 10),
  };
};

const searchTextMaxCharacters = 200;

/** Whether the server accepts the length of a text to search for. */
export const isSearchable = (text: string): boolean =>
  Array.from(text.trim()).length <= searchTextMaxCharacters;

/**
 * How many of the first hits match by a title, a subtitle or a number. After them, the server lists the hits
 * that match only by a credited person, a theme, a book or the lyrics.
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
