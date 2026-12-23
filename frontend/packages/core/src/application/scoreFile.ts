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

export interface ScoreFileReader {
  /** Fails with `notFound` when no work has the ID. */
  readonly versions: (
    musicWorkId: string,
  ) => Promise<Result<readonly Version[]>>;
}

export interface ScoreFileWriter<Content extends Sized> {
  /** The new file replaces the version's file of the same score type. */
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
