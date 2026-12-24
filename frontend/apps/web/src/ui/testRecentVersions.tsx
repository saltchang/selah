import type { RecentVersionActions } from "./RecentVersions";

/** The recent versions of a member who opened none, on a server that records nothing. */
export const noRecentVersions: RecentVersionActions = {
  list: () =>
    Promise.resolve({ ok: true, value: { versions: [], isCopy: false } }),
  record: () => Promise.resolve({ ok: false, error: { kind: "unexpected" } }),
  forget: () => Promise.resolve({ ok: true, value: null }),
};
