import { expect, test } from "vitest";
import { undescribedVersion } from "../domain/undescribedVersion";
import type { MusicWorkReader, MusicWorkWriter } from "./library";
import {
  createMusicWork,
  deleteMusicWork,
  getMusicWork,
  listMusicWorks,
  updateMusicWork,
} from "./library";

const page = {
  items: [{ id: "w1", title: "Amazing Grace", versionCount: 2, revision: 1 }],
  nextCursor: "w1",
};

test("reads the page after the cursor from the reader", async () => {
  const cursors: (string | null)[] = [];
  const reader: MusicWorkReader = {
    get: () => Promise.reject(new Error("not read")),
    list: (cursor) => {
      cursors.push(cursor);
      return Promise.resolve({ ok: true, value: page });
    },
  };

  const result = await listMusicWorks(reader)("w0");

  expect(result).toEqual({ ok: true, value: page });
  expect(cursors).toEqual(["w0"]);
});

test("returns the reader's error", async () => {
  const reader: MusicWorkReader = {
    get: () => Promise.reject(new Error("not read")),
    list: () =>
      Promise.resolve({
        ok: false,
        error: { kind: "unavailable", requestId: "r1" },
      }),
  };

  expect(await listMusicWorks(reader)(null)).toEqual({
    ok: false,
    error: { kind: "unavailable", requestId: "r1" },
  });
});

const details = {
  subtitle: null,
  year: 1779,
  background: null,
  interpretation: null,
};
const work = {
  id: "w1",
  title: "Amazing Grace",
  versionCount: 1,
  revision: 1,
  ...details,
};

test("reads one work by its ID from the reader", async () => {
  const ids: string[] = [];
  const reader: MusicWorkReader = {
    list: () => Promise.reject(new Error("not listed")),
    get: (id) => {
      ids.push(id);
      return Promise.resolve({ ok: true, value: work });
    },
  };

  expect(await getMusicWork(reader)("w1")).toEqual({ ok: true, value: work });
  expect(ids).toEqual(["w1"]);
});

const recording = () => {
  const calls: unknown[] = [];
  const writer: MusicWorkWriter = {
    create: (created, key) => {
      calls.push(["create", created, key]);
      return Promise.resolve({ ok: true, value: work });
    },
    update: (target, change) => {
      calls.push(["update", target, change]);
      return Promise.resolve({
        ok: false,
        error: { kind: "conflict", requestId: "r2" },
      });
    },
    delete: (id) => {
      calls.push(["delete", id]);
      return Promise.resolve({ ok: true, value: null });
    },
  };
  return { writer, calls };
};

test("creates a work with its first version and the idempotency key", async () => {
  const { writer, calls } = recording();

  const { revision: _, ...version } = {
    ...undescribedVersion,
    catalogNumber: null,
  };
  const created = { title: "Amazing Grace", ...details, version };

  const result = await createMusicWork(writer)(created, "k1");

  expect(result).toEqual({ ok: true, value: work });
  expect(calls).toEqual([["create", created, "k1"]]);
});

test("updates a work at its revision and returns the writer's error", async () => {
  const { writer, calls } = recording();

  const result = await updateMusicWork(writer)(
    { id: "w1", revision: 3 },
    { title: "Grace", ...details },
  );

  expect(result).toEqual({
    ok: false,
    error: { kind: "conflict", requestId: "r2" },
  });
  expect(calls).toEqual([
    ["update", { id: "w1", revision: 3 }, { title: "Grace", ...details }],
  ]);
});

test("deletes a work by its ID", async () => {
  const { writer, calls } = recording();

  expect(await deleteMusicWork(writer)("w1")).toEqual({
    ok: true,
    value: null,
  });
  expect(calls).toEqual([["delete", "w1"]]);
});
