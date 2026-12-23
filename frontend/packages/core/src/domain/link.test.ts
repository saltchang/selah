import { expect, test } from "vitest";
import {
  parsePassage,
  parseThemeName,
  passageNumbers,
  scriptureBooks,
  type ScripturePassage,
} from "./link";

test("trims the name of a theme and counts characters, not UTF-16 units", () => {
  expect(parseThemeName(" 恩典 ")).toBe("恩典");
  expect(parseThemeName("🎵".repeat(50))).toBe("🎵".repeat(50));
});

test.each([" ", "a".repeat(51), "a\u0007b"])(
  "refuses the theme %j",
  (typed) => {
    expect(parseThemeName(typed)).toBeNull();
  },
);

test("has the 66 books in the order of the canon", () => {
  expect(new Set(scriptureBooks).size).toBe(66);
  expect([scriptureBooks[0], scriptureBooks[39], scriptureBooks[65]]).toEqual([
    "GEN",
    "MAT",
    "REV",
  ]);
});

type Typed = readonly [
  book: string,
  startChapter: string,
  startVerse: string,
  endChapter: string,
  endVerse: string,
];

const parse = ([book, startChapter, startVerse, endChapter, endVerse]: Typed) =>
  parsePassage({ book, startChapter, startVerse, endChapter, endVerse });

test.each<readonly [Typed, string]>([
  [["EPH", "2", "8", "", "9"], "2:8–9"],
  [["EPH", " 2 ", "8", "", ""], "2:8"],
  [["PSA", "23", "", "", ""], "23"],
  [["PSA", "1", "", "2", ""], "1–2"],
  [["GEN", "1", "1", "2", "3"], "1:1–2:3"],
  [["GEN", "1", "9", "2", "3"], "1:9–2:3"],
  [["PSA", "150", "176", "150", "176"], "150:176"],
])("reads %j as %s", (typed, numbers) => {
  const parsed = parse(typed);
  expect(parsed).toMatchObject({ ok: true, value: { book: typed[0] } });
  expect(
    passageNumbers((parsed as Readonly<{ value: ScripturePassage }>).value),
  ).toBe(numbers);
});

test("ends a passage without an end at its start", () => {
  expect(parse(["EPH", "2", "8", "", ""])).toEqual({
    ok: true,
    value: {
      book: "EPH",
      startChapter: 2,
      startVerse: 8,
      endChapter: 2,
      endVerse: 8,
    },
  });
});

test.each<readonly [Typed, string, string]>([
  [["", "1", "", "", ""], "book", "unknown"],
  [["Ephesians", "1", "", "", ""], "book", "unknown"],
  [["EPH", "", "", "", ""], "startChapter", "unknown"],
  [["EPH", "0", "", "", ""], "startChapter", "unknown"],
  [["EPH", "7", "", "", ""], "startChapter", "unknown"],
  [["EPH", "1.5", "", "", ""], "startChapter", "unknown"],
  [["EPH", "two", "", "", ""], "startChapter", "unknown"],
  [["EPH", "1", "177", "", ""], "startVerse", "unknown"],
  [["EPH", "1", "", "7", ""], "endChapter", "unknown"],
  [["EPH", "2", "", "1", ""], "endChapter", "beforeStart"],
  [["EPH", "1", "1", "", "177"], "endVerse", "unknown"],
  [["EPH", "1", "", "", "3"], "startVerse", "missing"],
  [["EPH", "1", "1", "2", ""], "endVerse", "missing"],
  [["EPH", "2", "9", "", "8"], "endVerse", "beforeStart"],
])("refuses %j because of %s, which is %s", (typed, field, reason) => {
  expect(parse(typed)).toEqual({ ok: false, problem: { field, reason } });
});
