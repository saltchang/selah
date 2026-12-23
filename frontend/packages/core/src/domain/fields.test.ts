import { expect, test } from "vitest";
import { changedFields, isSame } from "./fields";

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

test("compares the content of lists and objects, and their order", () => {
  const [verse, chorus] = [
    { label: "V1", text: "a" },
    { label: "C", text: "b" },
  ];

  expect(isSame([verse, chorus], [{ ...verse }, { ...chorus }])).toBe(true);
  expect(isSame([verse, chorus], [chorus, verse])).toBe(false);
  expect(isSame([verse], [verse, chorus])).toBe(false);
  expect(isSame([verse], [{ ...verse, text: "c" }])).toBe(false);
  expect(isSame([], null)).toBe(false);
});
