import type { MusicWorkSummary } from "../domain/library";
import type { Result } from "./result";

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface MusicWorkReader {
  readonly list: (
    cursor: string | null,
  ) => Promise<Result<Page<MusicWorkSummary>>>;
}

export const listMusicWorks =
  (reader: MusicWorkReader) =>
  (cursor: string | null): Promise<Result<Page<MusicWorkSummary>>> =>
    reader.list(cursor);
