import type { Theme } from "../domain/link";
import type { PersonSummary } from "../domain/person";
import type { FilterOptions, SearchHit, SearchQuery } from "../domain/search";
import type { Page } from "./library";
import type { Result } from "./result";

export interface SearchPage extends Page<SearchHit> {
  /** The themes whose name has the text. Only the first page has them. */
  readonly themes: readonly Theme[];
  /** The people whose name has the text. Only the first page has them. */
  readonly people: readonly PersonSummary[];
}

export interface SearchReader {
  readonly search: (
    query: SearchQuery,
    cursor: string | null,
  ) => Promise<Result<SearchPage>>;
  /** The values that the versions and the works of the library have. */
  readonly filters: () => Promise<Result<FilterOptions>>;
}

export const searchLibrary =
  (reader: SearchReader) =>
  (query: SearchQuery, cursor: string | null): Promise<Result<SearchPage>> =>
    // Only a text matches a person, a theme or lyrics, so without one a type would hide every work.
    reader.search(query.text === "" ? { ...query, type: null } : query, cursor);
