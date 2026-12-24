import type { RecentVersion } from "../domain/recentVersion";
import type { OfflineStorage } from "./offline";
import type { Result } from "./result";

export interface RecentVersionGateway {
  /** The versions that the member opened on any device, from the last one. */
  readonly list: () => Promise<Result<readonly RecentVersion[]>>;
  /** Puts the version at the start of the member's list. */
  readonly record: (versionId: string) => Promise<Result<null>>;
}

export interface RecentVersions {
  readonly versions: readonly RecentVersion[];
  /** True when the list is the copy that the device kept. */
  readonly isCopy: boolean;
}

/** Reads the member's list and keeps a copy on the device, or reads that copy while the server cannot be reached. */
export const listRecentVersions =
  <Content>(
    { list }: Pick<RecentVersionGateway, "list">,
    storage: Pick<
      OfflineStorage<Content>,
      "keepRecentVersions" | "recentVersions"
    >,
  ) =>
  async (): Promise<Result<RecentVersions>> => {
    const keep = storage.keepRecentVersions();
    const sent = await list();
    if (sent.ok) {
      // The list shows without waiting for the device, whose storage may fail or never answer.
      void keep(sent.value);
      return { ok: true, value: { versions: sent.value, isCopy: false } };
    }
    if (sent.error.kind !== "unavailable") return sent;
    const kept = await storage.recentVersions();
    return kept.ok
      ? { ok: true, value: { versions: kept.value, isCopy: true } }
      : sent;
  };
