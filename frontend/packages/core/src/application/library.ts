import type {
  MusicWork,
  MusicWorkFields,
  MusicWorkSummary,
} from "../domain/library";
import type { Result } from "./result";

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface MusicWorkReader {
  readonly list: (
    cursor: string | null,
  ) => Promise<Result<Page<MusicWorkSummary>>>;
  /** Fails with `notFound` when no work has the ID. */
  readonly get: (id: string) => Promise<Result<MusicWork>>;
}

export interface MusicWorkWriter {
  /** A request again with the same key returns the work of the first request. */
  readonly create: (
    title: string,
    idempotencyKey: string,
  ) => Promise<Result<MusicWorkSummary>>;
  /** Keeps each field that `change` leaves out. Fails with `conflict` when `revision` is not the work's current revision. */
  readonly update: (
    work: Readonly<Pick<MusicWorkSummary, "id" | "revision">>,
    change: Readonly<Partial<MusicWorkFields>>,
  ) => Promise<Result<MusicWork>>;
}

export const listMusicWorks =
  (reader: MusicWorkReader) =>
  (cursor: string | null): Promise<Result<Page<MusicWorkSummary>>> =>
    reader.list(cursor);

export const getMusicWork =
  (reader: MusicWorkReader) =>
  (id: string): Promise<Result<MusicWork>> =>
    reader.get(id);

export const createMusicWork =
  (writer: MusicWorkWriter) =>
  (title: string, idempotencyKey: string): Promise<Result<MusicWorkSummary>> =>
    writer.create(title, idempotencyKey);

export const updateMusicWork =
  (writer: MusicWorkWriter) =>
  (
    work: Readonly<Pick<MusicWorkSummary, "id" | "revision">>,
    change: Readonly<Partial<MusicWorkFields>>,
  ): Promise<Result<MusicWork>> =>
    writer.update(work, change);
