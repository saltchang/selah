import { expect, test } from "vitest";
import {
  areWithinLimits,
  cleanedSection,
  isSectionLabel,
  isSectionText,
  sectionKinds,
  type LyricSection,
} from "./lyrics";

const verse: LyricSection = {
  kind: "verse",
  label: "V1",
  text: "First line\nSecond line",
};

test("offers the five kinds of the server", () => {
  expect(sectionKinds).toEqual(["verse", "chorus", "bridge", "tag", "intro"]);
});

test("cleans the label and the text, and keeps the line breaks inside the text", () => {
  expect(
    cleanedSection({
      kind: "verse",
      label: " V1 ",
      text: "\nFirst line\r\nSecond line\n",
    }),
  ).toEqual(verse);
});

test.each(["C", "副歌", "🎵".repeat(20)])("accepts the label %j", (label) => {
  expect(isSectionLabel(label)).toBe(true);
});

test.each(["", "  ", "a".repeat(21), "V\n1", "V\u00071"])(
  "refuses the label %j",
  (label) => {
    expect(isSectionLabel(label)).toBe(false);
  },
);

test.each([
  ["a", true],
  ["First line\n\nThird line", true],
  ["a".repeat(10_000), true],
  ["", false],
  [" \n ", false],
  ["a\u0007b", false],
  ["a".repeat(10_001), false],
])("decides whether the text of a section is accepted", (text, accepted) => {
  expect(isSectionText(text)).toBe(accepted);
});

test("allows 50 sections, and 10,000 characters in all the sections together", () => {
  const sections = (count: number, characters: number) =>
    Array.from({ length: count }, () => ({
      ...verse,
      text: "🎵".repeat(characters),
    }));

  expect(areWithinLimits([])).toBe(true);
  expect(areWithinLimits(sections(50, 200))).toBe(true);
  expect(areWithinLimits(sections(51, 1))).toBe(false);
  expect(areWithinLimits(sections(2, 5_001))).toBe(false);
});
