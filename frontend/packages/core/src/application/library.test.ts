import { expect, test } from "vitest";
import type { MusicWorkReader } from "./library";
import { listMusicWorks } from "./library";

const page = {
  items: [{ id: "w1", title: "Amazing Grace", versionCount: 2 }],
  nextCursor: "w1",
};

test("reads the page after the cursor from the reader", async () => {
  const cursors: (string | null)[] = [];
  const reader: MusicWorkReader = {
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
