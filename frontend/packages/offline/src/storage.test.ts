import type { SavedMusicWork } from "@selah/core/application/offline";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type { Version } from "@selah/core/domain/version";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { indexedDbStorage } from "./storage";

const version = (fileIds: readonly string[]): Version => ({
  ...undescribedVersion,
  kind: "recording",
  key: "Bb",
  id: "v1",
  catalogNumber: 1,
  scoreFiles: fileIds.map((id) => ({
    id,
    scoreType: "staff" as const,
    format: "pdf",
    size: 3,
  })),
});

const saved = (fileIds: readonly string[]): SavedMusicWork => ({
  work: { id: "w1", title: "Amazing Grace", versionCount: 1, revision: 1 },
  versions: [version(fileIds)],
});

const bytes = (...values: readonly number[]) => new Uint8Array(values).buffer;

const freshStorage = () => {
  const factory = new IDBFactory();
  return indexedDbStorage(() => factory);
};

const failingFactory = () =>
  ({
    open: () => {
      throw new Error("IndexedDB is not available");
    },
  }) as unknown as IDBFactory;

describe("indexedDbStorage", () => {
  it("returns the saved work and the bytes of its score files", async () => {
    const storage = freshStorage();

    await storage.save(saved(["f1"]), [["f1", bytes(1, 2, 3)]]);

    expect(await storage.works()).toEqual({
      ok: true,
      value: [saved(["f1"])],
    });
    const file = await storage.scoreFile("f1");
    expect(file.ok && [...new Uint8Array(file.value)]).toEqual([1, 2, 3]);
  });

  it("replaces the saved copy of a work and drops its score files that are gone", async () => {
    const storage = freshStorage();
    await storage.save(saved(["f1", "f2"]), [
      ["f1", bytes(1)],
      ["f2", bytes(2)],
    ]);

    await storage.save(saved(["f2", "f3"]), [
      ["f2", bytes(4)],
      ["f3", bytes(3)],
    ]);

    expect(await storage.works()).toEqual({
      ok: true,
      value: [saved(["f2", "f3"])],
    });
    expect(await storage.scoreFile("f1")).toEqual({
      ok: false,
      error: { kind: "notFound" },
    });
    const file = await storage.scoreFile("f2");
    expect(file.ok && [...new Uint8Array(file.value)]).toEqual([4]);
  });

  it("fills in the fields that a copy from before they existed lacks", async () => {
    const storage = freshStorage();
    const old = { id: "v1", catalogNumber: 1, scoreFiles: [] } as const;
    const { work } = saved([]);

    await storage.save({ work, versions: [old as unknown as Version] }, []);

    expect(await storage.works()).toEqual({
      ok: true,
      value: [{ work, versions: [{ ...undescribedVersion, ...old }] }],
    });
  });

  it("deletes everything on clear", async () => {
    const storage = freshStorage();
    await storage.save(saved(["f1"]), [["f1", bytes(1)]]);

    expect(await storage.clear()).toEqual({ ok: true, value: null });

    expect(await storage.works()).toEqual({ ok: true, value: [] });
    expect(await storage.scoreFile("f1")).toEqual({
      ok: false,
      error: { kind: "notFound" },
    });
  });
});

describe("indexedDbStorage failures", () => {
  it("fails with storageFailed when IndexedDB does not open", async () => {
    const storage = indexedDbStorage(failingFactory);
    const failed = { ok: false, error: { kind: "storageFailed" } };

    expect(await storage.save(saved([]), [])).toEqual(failed);
    expect(await storage.works()).toEqual(failed);
    expect(await storage.scoreFile("f1")).toEqual(failed);
    expect(await storage.clear()).toEqual(failed);
  });

  it("fails with storageFailed in a browser without IndexedDB", async () => {
    expect(await indexedDbStorage().works()).toEqual({
      ok: false,
      error: { kind: "storageFailed" },
    });
  });

  it("saves nothing when a part of the save fails", async () => {
    const storage = freshStorage();

    const unstorable = (() => undefined) as unknown as ArrayBuffer;
    const result = await storage.save(saved(["f1", "f2"]), [
      ["f1", bytes(1)],
      ["f2", unstorable],
    ]);

    expect(result).toEqual({ ok: false, error: { kind: "storageFailed" } });
    expect(await storage.works()).toEqual({ ok: true, value: [] });
  });
});
