import { expect, test } from "vitest";
import {
  countNamed,
  isSearchable,
  versionsByLanguage,
  type VersionHit,
} from "./search";

const version = (catalogNumber: number, language: string | null) =>
  ({
    id: `v${catalogNumber}`,
    catalogNumber,
    kind: "translation",
    language,
    key: null,
    lyricsExcerpt: null,
  }) satisfies VersionHit;

test("groups versions by language in the order of the first version of each", () => {
  const [first, second, third, fourth] = [
    version(1, "zh-Hant"),
    version(2, null),
    version(3, "en"),
    version(4, "zh-Hant"),
  ];

  expect(versionsByLanguage([first, second, third, fourth])).toEqual([
    { language: "zh-Hant", versions: [first, fourth] },
    { language: null, versions: [second] },
    { language: "en", versions: [third] },
  ]);
});

test("counts characters and not UTF-16 units, without the spaces around the text", () => {
  expect(isSearchable(` ${"🎵".repeat(200)} `)).toBe(true);
  expect(isSearchable("a".repeat(201))).toBe(false);
});

test("counts the first hits that match by a title, a subtitle or the start of a number", () => {
  const hit = (title: string, subtitle: string | null, number: number) => ({
    work: { id: title, title, subtitle },
    versions: [version(number, null)],
  });
  const hits = [
    hit("Psalm 12", null, 1),
    hit("Psalm", "No. 12", 2),
    hit("Grace", null, 120),
    hit("Credited", null, 312),
  ];

  expect(countNamed(hits, " 12 ")).toBe(3);
  expect(countNamed(hits, "PSALM")).toBe(2);
  expect(countNamed(hits, "John")).toBe(0);
  expect(countNamed(hits.slice(0, 2), "psalm")).toBe(2);
});
