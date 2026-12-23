import type { SearchHit } from "../domain/search";
import type { Page } from "./library";
import type { Result } from "./result";

export interface SearchReader {
  readonly search: (
    text: string,
    cursor: string | null,
  ) => Promise<Result<Page<SearchHit>>>;
}

export const searchLibrary =
  (reader: SearchReader) =>
  (text: string, cursor: string | null): Promise<Result<Page<SearchHit>>> =>
    reader.search(text, cursor);
