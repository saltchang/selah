import { expect, test } from "vitest";
import type { RecentVersion } from "../domain/recentVersion";
import { listRecentVersions } from "./recentVersion";
import type { Result } from "./result";

const versionOf = (title: string): RecentVersion => ({
  work: { id: "w1", title },
  version: {
    id: "v1",
    catalogNumber: 7,
    kind: "translation",
    language: null,
    key: null,
  },
});
const sent = [versionOf("From the server")];
const copy = [versionOf("From the device")];
const failed = (kind: "unavailable" | "notFound" | "storageFailed") =>
  ({ ok: false, error: { kind } }) as const;

const setUp = (
  answer: Result<readonly RecentVersion[]>,
  recentVersions: Result<readonly RecentVersion[]> = { ok: true, value: copy },
  keeps: Result<null> = { ok: true, value: null },
) => {
  const kept: (readonly RecentVersion[])[] = [];
  const list = listRecentVersions(
    { list: () => Promise.resolve(answer) },
    {
      keepRecentVersions: () => (versions) => {
        kept.push(versions);
        return Promise.resolve(keeps);
      },
      recentVersions: () => Promise.resolve(recentVersions),
    },
  );
  return { kept, list };
};

test("lists the versions of the server and keeps a copy on the device", async () => {
  const { kept, list } = setUp({ ok: true, value: sent });

  expect(await list()).toEqual({
    ok: true,
    value: { versions: sent, isCopy: false },
  });
  expect(kept).toEqual([sent]);
});

test("lists the versions of the server when the device cannot keep a copy", async () => {
  const { list } = setUp(
    { ok: true, value: sent },
    failed("storageFailed"),
    failed("storageFailed"),
  );

  expect(await list()).toEqual({
    ok: true,
    value: { versions: sent, isCopy: false },
  });
});

test("lists the versions of the server while the device does not answer", async () => {
  const list = listRecentVersions(
    { list: () => Promise.resolve({ ok: true, value: sent }) },
    {
      keepRecentVersions: () => () => new Promise(() => {}),
      recentVersions: () => new Promise(() => {}),
    },
  );

  expect(await list()).toEqual({
    ok: true,
    value: { versions: sent, isCopy: false },
  });
});

test("lists the copy on the device while the server cannot be reached", async () => {
  const { kept, list } = setUp(failed("unavailable"));

  expect(await list()).toEqual({
    ok: true,
    value: { versions: copy, isCopy: true },
  });
  expect(kept).toEqual([]);
});

test("says that the server cannot be reached when the device has no copy", async () => {
  const { list } = setUp(failed("unavailable"), failed("notFound"));

  expect(await list()).toEqual(failed("unavailable"));
});

test("passes on why the server refused the list", async () => {
  const { list } = setUp(failed("notFound"));

  expect(await list()).toEqual(failed("notFound"));
});
