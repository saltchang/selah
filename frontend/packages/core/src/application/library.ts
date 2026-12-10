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

export interface MusicWorkWriter {
  /** A request again with the same key returns the work of the first request. */
  readonly create: (
    title: string,
    idempotencyKey: string,
  ) => Promise<Result<MusicWorkSummary>>;
  /** Fails with `conflict` when `revision` is not the work's current revision. */
  readonly update: (
    work: Readonly<Pick<MusicWorkSummary, "id" | "revision">>,
    title: string,
  ) => Promise<Result<MusicWorkSummary>>;
}

export const listMusicWorks =
  (reader: MusicWorkReader) =>
  (cursor: string | null): Promise<Result<Page<MusicWorkSummary>>> =>
    reader.list(cursor);

export const createMusicWork =
  (writer: MusicWorkWriter) =>
  (title: string, idempotencyKey: string): Promise<Result<MusicWorkSummary>> =>
    writer.create(title, idempotencyKey);

export const updateMusicWork =
  (writer: MusicWorkWriter) =>
  (
    work: Readonly<Pick<MusicWorkSummary, "id" | "revision">>,
    title: string,
  ): Promise<Result<MusicWorkSummary>> =>
    writer.update(work, title);
