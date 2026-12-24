import { expect, test } from "vitest";
import {
  firstScoreType,
  isReadable,
  scoreFileName,
  scoreTypesOf,
  scoreTypeToShow,
} from "./scoreFile";

const file = { id: "f1", scoreType: "staff", size: 1 } as const;

test("the score reader shows a PDF score file", () => {
  expect(isReadable({ ...file, format: "pdf" })).toBe(true);
});

test("the score reader does not show a format it does not know", () => {
  expect(isReadable({ ...file, format: "musicxml" })).toBe(false);
});

const chordPdf = { ...file, scoreType: "chord", format: "pdf" } as const;
const staffMusicXml = { ...file, format: "musicxml" } as const;

test("lists each score type once, in the order of the score types", () => {
  expect(
    scoreTypesOf([chordPdf, staffMusicXml, { ...file, format: "midi" }]),
  ).toEqual(["staff", "chord"]);
});

test("shows the first score type that the score reader can show", () => {
  expect(firstScoreType([staffMusicXml, chordPdf])).toBe("chord");
});

test("shows the first score type when the score reader can show none", () => {
  expect(firstScoreType([staffMusicXml])).toBe("staff");
  expect(firstScoreType([])).toBeUndefined();
});

test("shows the score type that the member picked, or else the first one", () => {
  expect(scoreTypeToShow([staffMusicXml, chordPdf], "staff")).toBe("staff");
  expect(scoreTypeToShow([staffMusicXml, chordPdf], "lead")).toBe("chord");
  expect(scoreTypeToShow([staffMusicXml, chordPdf], undefined)).toBe("chord");
});

test.each([
  ["pdf", "101 Grace staff.pdf"],
  ["musicxml", "101 Grace staff.musicxml"],
  ["mxl", "101 Grace staff.mxl"],
  ["midi", "101 Grace staff.mid"],
])("names a downloaded %s file %s", (format, name) => {
  expect(
    scoreFileName({ catalogNumber: 101, title: "Grace" }, "staff", format),
  ).toBe(name);
});

test("replaces the characters that a file name cannot have", () => {
  expect(
    scoreFileName(
      { catalogNumber: 7, title: 'A/B\\C: "D"?\n*<E>|' },
      "staff",
      "pdf",
    ),
  ).toBe("7 A_B_C_ _D_____E__ staff.pdf");
});
