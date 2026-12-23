import type { Theme } from "../domain/link";
import type { PersonSummary } from "../domain/person";
import type { SearchHit, Suggested } from "../domain/search";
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
    text: string,
    cursor: string | null,
  ) => Promise<Result<SearchPage>>;
  readonly suggest: (text: string) => Promise<Result<Suggested>>;
}

export const searchLibrary =
  (reader: SearchReader) =>
  (text: string, cursor: string | null): Promise<Result<SearchPage>> =>
    reader.search(text, cursor);

export const suggestMatches =
  (reader: SearchReader) =>
  (text: string): Promise<Result<Suggested>> =>
    reader.suggest(text);
