import {
  maxScoreFileBytes,
  type ScoreFile,
  type ScoreType,
} from "../domain/scoreFile";
import type { Version } from "../domain/version";
import type { Result } from "./result";

export interface Sized {
  readonly size: number;
}

/** A page that the score reader is drawing. */
export interface PageDrawing<Drawing> {
  /** Null once the drawing is cancelled. It rejects when the page cannot be drawn. */
  readonly drawn: Promise<Drawing | null>;
  readonly cancel: () => void;
}

/** An open score file, whose pages the score reader draws one by one. */
export interface ScoreDocument<Drawing> {
  /** The size of each page, in points. */
  readonly pages: readonly Readonly<{ width: number; height: number }>[];
  /** Draws the page at `index` about `width` pixels wide. */
  readonly draw: (index: number, width: number) => PageDrawing<Drawing>;
  /** Frees the memory of the file. */
  readonly close: () => void;
}

/** Downloads a score file to a place on the member's device under the name. */
export type DownloadScoreFile = (
  fileId: string,
  name: string,
) => Promise<Result<null>>;

export interface ScoreFileReader {
  /** Fails with `notFound` when no work has the ID. */
  readonly versions: (
    musicWorkId: string,
  ) => Promise<Result<readonly Version[]>>;
}

export interface ScoreFileWriter<Content extends Sized> {
  /** The new file replaces the version's file of the same score type and format. */
  readonly upload: (
    versionId: string,
    scoreType: ScoreType,
    content: Content,
  ) => Promise<Result<ScoreFile>>;
}

export const listVersions =
  (reader: ScoreFileReader) =>
  (musicWorkId: string): Promise<Result<readonly Version[]>> =>
    reader.versions(musicWorkId);

const tooLarge: Result<never> = { ok: false, error: { kind: "invalid" } };

/** Fails with `invalid`, without sending it, when the content is larger than the server accepts. */
export const uploadScoreFile =
  <Content extends Sized>(writer: ScoreFileWriter<Content>) =>
  (
    versionId: string,
    scoreType: ScoreType,
    content: Content,
  ): Promise<Result<ScoreFile>> =>
    content.size > maxScoreFileBytes
      ? Promise.resolve(tooLarge)
      : writer.upload(versionId, scoreType, content);
