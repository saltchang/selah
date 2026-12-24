import type { MusicWorkName } from "./library";
import type { Version } from "./version";

/** A version that the member opened, with what a list of versions shows about it. */
export interface RecentVersion {
  readonly work: MusicWorkName;
  readonly version: Readonly<
    Pick<Version, "id" | "catalogNumber" | "kind" | "language" | "key">
  >;
}
