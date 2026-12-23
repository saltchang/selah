import type {
  NewVersion,
  Version,
  VersionFields,
  VersionOfWork,
} from "../domain/version";
import type { Result } from "./result";

export interface VersionReader {
  /** Fails with `notFound` when no version has the ID. */
  readonly get: (id: string) => Promise<Result<VersionOfWork>>;
}

export interface VersionWriter {
  /**
   * A request again with the same key and the same version returns the version of the first request. Fails with
   * `catalogNumberTaken` when another version has the catalog number.
   */
  readonly create: (
    musicWorkId: string,
    version: NewVersion,
    idempotencyKey: string,
  ) => Promise<Result<VersionOfWork>>;
  /**
   * Keeps each field that `change` leaves out. Fails with `conflict` when `revision` is not the version's current
   * revision, and with `catalogNumberTaken` when another version has the catalog number.
   */
  readonly update: (
    version: Readonly<Pick<Version, "id" | "revision">>,
    change: Readonly<Partial<VersionFields>>,
  ) => Promise<Result<VersionOfWork>>;
  /** Deletes the version with its score files. Fails with `alreadyExists` when the work has no other version. */
  readonly delete: (id: string) => Promise<Result<null>>;
}

export const getVersion =
  (reader: VersionReader) =>
  (id: string): Promise<Result<VersionOfWork>> =>
    reader.get(id);

export const createVersion =
  (writer: VersionWriter) =>
  (
    musicWorkId: string,
    version: NewVersion,
    idempotencyKey: string,
  ): Promise<Result<VersionOfWork>> =>
    writer.create(musicWorkId, version, idempotencyKey);

export const updateVersion =
  (writer: VersionWriter) =>
  (
    version: Readonly<Pick<Version, "id" | "revision">>,
    change: Readonly<Partial<VersionFields>>,
  ): Promise<Result<VersionOfWork>> =>
    writer.update(version, change);

export const deleteVersion =
  (writer: VersionWriter) =>
  (id: string): Promise<Result<null>> =>
    writer.delete(id);
