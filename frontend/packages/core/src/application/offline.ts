import type { MusicWorkName } from "../domain/library";
import type { RecentVersion } from "../domain/recentVersion";
import { isReadable } from "../domain/scoreFile";
import type { Version } from "../domain/version";
import type { Result } from "./result";
import type { ScoreFileReader } from "./scoreFile";

/** A work as the device saved it for offline use. */
export interface SavedMusicWork {
  readonly work: MusicWorkName;
  readonly versions: readonly Version[];
}

/** Reads the content of a score file by its ID. */
export type ScoreFileContent<Content> = (
  fileId: string,
) => Promise<Result<Content>>;

/** The client's offline storage on the device. */
export interface OfflineStorage<Content> {
  /** Replaces the saved copy of the work and the content of its score files in one transaction; fails with `storageFailed`. */
  readonly save: (
    saved: SavedMusicWork,
    files: readonly (readonly [string, Content])[],
  ) => Promise<Result<null>>;
  readonly works: () => Promise<Result<readonly SavedMusicWork[]>>;
  /** Fails with `notFound` when the device has not saved the file. */
  readonly scoreFile: ScoreFileContent<Content>;
  /**
   * Called before the client asks the server for the list. The function it returns replaces the copy of the member's
   * recent versions, unless the device deleted the copy since: the list may then be of a member who signed out.
   */
  readonly keepRecentVersions: () => (
    versions: readonly RecentVersion[],
  ) => Promise<Result<null>>;
  /** Fails with `notFound` when the device has no copy. */
  readonly recentVersions: () => Promise<Result<readonly RecentVersion[]>>;
  /** Deletes the copy of the recent versions and keeps the saved works. */
  readonly forgetRecentVersions: () => Promise<Result<null>>;
  /** Deletes everything the device saved. */
  readonly clear: () => Promise<Result<null>>;
}

const downloaded = <Content>(
  results: readonly (readonly [string, Result<Content>])[],
): Result<readonly (readonly [string, Content])[]> => {
  const failed = results.find(([, result]) => !result.ok)?.[1];
  if (failed && !failed.ok) return failed;
  return {
    ok: true,
    value: results.flatMap(([id, result]) =>
      result.ok ? [[id, result.value] as const] : [],
    ),
  };
};

/** Saves the work, its versions and each PDF score file to the device, or nothing when a part does not load. */
export const saveMusicWork =
  <Content>(
    reader: ScoreFileReader,
    content: ScoreFileContent<Content>,
    storage: OfflineStorage<Content>,
  ) =>
  async (work: MusicWorkName): Promise<Result<null>> => {
    const versions = await reader.versions(work.id);
    if (!versions.ok) return versions;
    const readable = versions.value.flatMap((version) =>
      version.scoreFiles.filter(isReadable),
    );
    const files = downloaded(
      await Promise.all(
        readable.map(
          async (file) => [file.id, await content(file.id)] as const,
        ),
      ),
    );
    if (!files.ok) return files;
    return storage.save({ work, versions: versions.value }, files.value);
  };

/** Where to read a score file first. */
export type ScoreFileSource = "server" | "device";

/**
 * Reads a score file from the server, or its copy on the device while the server cannot be reached. With `device`, it
 * reads the server only for a file that the device has not saved.
 */
export const contentOrSaved =
  <Content>(
    content: ScoreFileContent<Content>,
    { scoreFile }: Pick<OfflineStorage<Content>, "scoreFile">,
  ) =>
  async (
    fileId: string,
    first: ScoreFileSource = "server",
  ): Promise<Result<Content>> => {
    if (first === "device") {
      const saved = await scoreFile(fileId);
      return saved.ok ? saved : content(fileId);
    }
    const sent = await content(fileId);
    if (sent.ok || sent.error.kind !== "unavailable") return sent;
    const saved = await scoreFile(fileId);
    return saved.ok ? saved : sent;
  };

/**
 * Whether the device has the version with each of its PDF score files.
 * shortcut: a new file keeps the ID of the one it replaces, so one of the same size counts as saved; compare a revision
 * of the file when the server sends one.
 */
export const isVersionSaved = (
  works: readonly SavedMusicWork[],
  { id, scoreFiles }: Version,
): boolean => {
  const saved = works
    .flatMap(({ versions }) => versions)
    .find((version) => version.id === id);
  return (
    saved !== undefined &&
    scoreFiles
      .filter(isReadable)
      .every((file) =>
        saved.scoreFiles.some(
          (copy) => copy.id === file.id && copy.size === file.size,
        ),
      )
  );
};

const notSaved: Result<never> = { ok: false, error: { kind: "notFound" } };

/** The versions of a work that the device saved; fails with `notFound` for a work it has not saved. */
export const savedVersions =
  <Content>(storage: OfflineStorage<Content>) =>
  async (musicWorkId: string): Promise<Result<readonly Version[]>> => {
    const works = await storage.works();
    if (!works.ok) return works;
    const saved = works.value.find(({ work }) => work.id === musicWorkId);
    return saved ? { ok: true, value: saved.versions } : notSaved;
  };
