import { expect, test } from "vitest";
import { changedFields } from "./fields";

test("keeps only the fields whose value differs from the current one", () => {
  const current = { id: "v1", key: "G", bpm: 72, copyright: null };

  expect(
    changedFields<Partial<typeof current>>(current, {
      key: "G",
      bpm: 80,
      copyright: null,
    }),
  ).toEqual({ bpm: 80 });
});
