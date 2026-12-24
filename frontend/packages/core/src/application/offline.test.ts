import { expect, test } from "vitest";
import type { MusicWorkName } from "../domain/library";
import { undescribedVersion } from "../domain/undescribedVersion";
import type { Version } from "../domain/version";
import type { OfflineStorage } from "./offline";
import {
  contentOrSaved,
  isVersionSaved,
  saveMusicWork,
  savedVersions,
} from "./offline";
import type { Result } from "./result";
import type { ScoreFileReader } from "./scoreFile";

const work: MusicWorkName = {
  id: "w1",
  title: "Amazing Grace",
};
const pdf = { id: "f1", scoreType: "staff", format: "pdf", size: 3 } as const;
const musicXml = { ...pdf, id: "f2", format: "musicxml" };
const versions: readonly Version[] = [
  {
    ...undescribedVersion,
    id: "v1",
    catalogNumber: 7,
    scoreFiles: [pdf, musicXml],
  },
];
const unavailable = { ok: false, error: { kind: "unavailable" } } as const;

const recordingStorage = (saved: Result<null> = { ok: true, value: null }) => {
  const calls: unknown[] = [];
  const storage: OfflineStorage<string> = {
    save: (copy, files) => {
      calls.push([copy, Object.fromEntries(files)]);
      return Promise.resolve(saved);
    },
    works: () => Promise.resolve({ ok: true, value: [{ work, versions }] }),
    scoreFile: () => Promise.resolve(unavailable),
    keepRecentVersions: () => () => Promise.resolve({ ok: true, value: null }),
    recentVersions: () => Promise.resolve(unavailable),
    forgetRecentVersions: () => Promise.resolve({ ok: true, value: null }),
    clear: () => Promise.resolve({ ok: true, value: null }),
  };
  return { calls, storage };
};

const reader = (
  listed: Result<readonly Version[]> = { ok: true, value: versions },
): ScoreFileReader => ({ versions: () => Promise.resolve(listed) });

test("saves the work, its versions and the content of each PDF score file together", async () => {
  const { calls, storage } = recordingStorage();
  const content = (id: string) =>
    Promise.resolve({ ok: true as const, value: `pdf ${id}` });

  const result = await saveMusicWork(reader(), content, storage)(work);

  expect(result).toEqual({ ok: true, value: null });
  expect(calls).toEqual([[{ work, versions }, { f1: "pdf f1" }]]);
});

test("saves nothing when a score file does not download", async () => {
  const { calls, storage } = recordingStorage();

  const result = await saveMusicWork(
    reader(),
    () => Promise.resolve(unavailable),
    storage,
  )(work);

  expect(result).toEqual(unavailable);
  expect(calls).toEqual([]);
});

test("saves nothing when the versions do not load", async () => {
  const { calls, storage } = recordingStorage();

  const result = await saveMusicWork(
    reader(unavailable),
    () => Promise.reject(new Error("not read")),
    storage,
  )(work);

  expect(result).toEqual(unavailable);
  expect(calls).toEqual([]);
});

test("returns the storage's failure", async () => {
  const failed = { ok: false, error: { kind: "storageFailed" } } as const;
  const { storage } = recordingStorage(failed);
  const content = () => Promise.resolve({ ok: true as const, value: "pdf" });

  expect(await saveMusicWork(reader(), content, storage)(work)).toEqual(failed);
});

test("reads the versions of a saved work from the storage", async () => {
  const { storage } = recordingStorage();

  expect(await savedVersions(storage)("w1")).toEqual({
    ok: true,
    value: versions,
  });
});

test("a work that the device has not saved is not found", async () => {
  const { storage } = recordingStorage();

  expect(await savedVersions(storage)("w2")).toEqual({
    ok: false,
    error: { kind: "notFound" },
  });
});

test("passes on the storage's failure to list the saved works", async () => {
  const storage: OfflineStorage<string> = {
    ...recordingStorage().storage,
    works: () => Promise.resolve(unavailable),
  };

  expect(await savedVersions(storage)("w1")).toEqual(unavailable);
});

const sent = { ok: true, value: "from the server" } as const;
const kept = { ok: true, value: "from the device" } as const;
const forbidden = { ok: false, error: { kind: "forbidden" } } as const;
const missing = { ok: false, error: { kind: "notFound" } } as const;

test.each<[string, Result<string>, Result<string>, Result<string>]>([
  ["the server's file", sent, kept, sent],
  ["the saved copy without a connection", unavailable, kept, kept],
  ["why the server refused the file", forbidden, kept, forbidden],
  ["that a file needs a connection", unavailable, missing, unavailable],
])("reads %s", async (_name, server, device, result) => {
  const read = contentOrSaved(() => Promise.resolve(server), {
    scoreFile: () => Promise.resolve(device),
  });

  expect(await read("f1")).toEqual(result);
});

test.each<[string, Result<string>, Result<string>, Result<string>]>([
  ["the saved copy before the server's file", sent, kept, kept],
  ["the server's file when the device has none", sent, missing, sent],
  ["why neither has the file", unavailable, missing, unavailable],
])("reads %s from the device first", async (_name, server, device, result) => {
  const read = contentOrSaved(() => Promise.resolve(server), {
    scoreFile: () => Promise.resolve(device),
  });

  expect(await read("f1", "device")).toEqual(result);
});

const saved = versions[0]!;

test.each([
  ["as the device saved it", saved, true],
  [
    "with another file that the reader does not show",
    { ...saved, scoreFiles: [pdf, { ...musicXml, id: "f3" }] },
    true,
  ],
  [
    "with another PDF file",
    { ...saved, scoreFiles: [pdf, { ...pdf, id: "f3" }] },
    false,
  ],
  [
    "with a new file in place of the saved one",
    { ...saved, scoreFiles: [{ ...pdf, size: 4 }] },
    false,
  ],
  ["that the device did not save", { ...saved, id: "v2" }, false],
])("tells whether the device has a version %s", (_name, version, isSaved) => {
  expect(isVersionSaved([{ work, versions }], version)).toBe(isSaved);
});
