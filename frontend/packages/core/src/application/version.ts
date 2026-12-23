import type { Version, VersionFields, VersionOfWork } from "../domain/version";
import type { Result } from "./result";

export interface VersionReader {
  /** Fails with `notFound` when no version has the ID. */
  readonly get: (id: string) => Promise<Result<VersionOfWork>>;
}

export interface VersionWriter {
  /**
   * Keeps each field that `change` leaves out. Fails with `conflict` when `revision` is not the version's current
   * revision, and with `catalogNumberTaken` when another version has the catalog number.
   */
  readonly update: (
    version: Readonly<Pick<Version, "id" | "revision">>,
    change: Readonly<Partial<VersionFields>>,
  ) => Promise<Result<VersionOfWork>>;
}

export const getVersion =
  (reader: VersionReader) =>
  (id: string): Promise<Result<VersionOfWork>> =>
    reader.get(id);

export const updateVersion =
  (writer: VersionWriter) =>
  (
    version: Readonly<Pick<Version, "id" | "revision">>,
    change: Readonly<Partial<VersionFields>>,
  ): Promise<Result<VersionOfWork>> =>
    writer.update(version, change);
