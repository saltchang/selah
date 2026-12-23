import { expect, test } from "vitest";
import { undescribedVersion } from "./undescribedVersion";
import {
  groupedVersions,
  parseNewVersion,
  parseVersionFields,
  type TypedVersion,
  type Version,
  type VersionKind,
} from "./version";

const typed = {
  catalogNumber: "101",
  kind: "arrangement",
  language: "zh-Hant",
  key: "Bb",
  timeSignature: "6/8",
  bpm: "72",
  copyright: "First line\nSecond line",
  lyrics: [{ kind: "verse", label: "V1", text: "First line" }],
} satisfies TypedVersion;

test("reads the eight fields that an editor typed", () => {
  expect(parseVersionFields(typed)).toEqual({
    ok: true,
    value: { ...typed, catalogNumber: 101, bpm: 72 },
  });
});

test("reads an empty or blank field as null", () => {
  expect(
    parseVersionFields({
      ...typed,
      language: "",
      key: " ",
      timeSignature: "",
      bpm: " ",
      copyright: "\n",
      lyrics: [],
    }),
  ).toEqual({
    ok: true,
    value: {
      catalogNumber: 101,
      kind: "arrangement",
      language: null,
      key: null,
      timeSignature: null,
      bpm: null,
      copyright: null,
      lyrics: [],
    },
  });
});

test.each([
  [" F♯m ", "F#m"],
  ["B♭", "Bb"],
])("reads the key %j as %s", (key, read) => {
  expect(parseVersionFields({ ...typed, key })).toMatchObject({
    ok: true,
    value: { key: read },
  });
});

test.each([
  ["catalogNumber", "1"],
  ["catalogNumber", "2147483647"],
  ["kind", "translation"],
  ["kind", "recording"],
  ["language", "nan"],
  ["language", "zh-Hant-TW"],
  ["key", "Am"],
  ["timeSignature", "1/1"],
  ["timeSignature", "32/32"],
  ["bpm", "20"],
  ["bpm", "400"],
  ["copyright", "a".repeat(10_000)],
])("accepts the %s %j", (field, text) => {
  expect(parseVersionFields({ ...typed, [field]: text }).ok).toBe(true);
});

test.each([
  ["catalogNumber", ""],
  ["catalogNumber", "0"],
  ["catalogNumber", "-1"],
  ["catalogNumber", "1.5"],
  ["catalogNumber", "2147483648"],
  ["kind", ""],
  ["kind", "cover"],
  ["language", "Chinese"],
  ["key", "H"],
  ["key", "bb"],
  ["key", "C##"],
  ["key", "C major"],
  ["timeSignature", "4"],
  ["timeSignature", "0/4"],
  ["timeSignature", "33/4"],
  ["timeSignature", "4/3"],
  ["timeSignature", "04/4"],
  ["timeSignature", "4 / 4"],
  ["bpm", "19"],
  ["bpm", "401"],
  ["bpm", "72.5"],
  ["bpm", "fast"],
  ["copyright", "a".repeat(10_001)],
  ["copyright", "a\u0007b"],
])("refuses the %s %j", (field, text) => {
  expect(parseVersionFields({ ...typed, [field]: text })).toEqual({
    ok: false,
    invalid: [field],
  });
});

test("cleans each section of the lyrics", () => {
  expect(
    parseVersionFields({
      ...typed,
      lyrics: [{ kind: "tag", label: " T ", text: "Line\r\n" }],
    }),
  ).toMatchObject({
    ok: true,
    value: { lyrics: [{ kind: "tag", label: "T", text: "Line" }] },
  });
});

test.each([
  ["a section without a label", [{ ...typed.lyrics[0], label: " " }]],
  ["a section without a text", [{ ...typed.lyrics[0], text: "" }]],
  ["too many sections", Array.from({ length: 51 }, () => typed.lyrics[0])],
])("refuses lyrics with %s", (_, lyrics: readonly unknown[]) => {
  expect(
    parseVersionFields({ ...typed, lyrics: lyrics as TypedVersion["lyrics"] }),
  ).toEqual({ ok: false, invalid: ["lyrics"] });
});

test("names every invalid field in the order of the form", () => {
  expect(
    parseVersionFields({ ...typed, bpm: "x", key: "x", catalogNumber: "" }),
  ).toEqual({ ok: false, invalid: ["catalogNumber", "key", "bpm"] });
});

const version = (id: string, kind: VersionKind): Version => ({
  ...undescribedVersion,
  id,
  kind,
  catalogNumber: 1,
  scoreFiles: [],
});

test("puts translations in the language group, and arrangements and recordings in the arrangement group", () => {
  const [recording, first, arrangement, second] = [
    version("v1", "recording"),
    version("v2", "translation"),
    version("v3", "arrangement"),
    version("v4", "translation"),
  ] as const;

  expect(groupedVersions([recording, first, arrangement, second])).toEqual([
    { group: "language", versions: [first, second] },
    { group: "arrangement", versions: [recording, arrangement] },
  ]);
});

test("leaves out a group without a version", () => {
  const arrangement = version("v1", "arrangement");

  expect(groupedVersions([arrangement])).toEqual([
    { group: "arrangement", versions: [arrangement] },
  ]);
  expect(groupedVersions([])).toEqual([]);
});

test("leaves the blank catalog number of a new version to the server", () => {
  const { catalogNumber: _, ...fields } = typed;
  expect(parseNewVersion({ ...typed, catalogNumber: " " })).toEqual({
    ok: true,
    value: { ...fields, bpm: 72, catalogNumber: null },
  });
  expect(parseNewVersion(typed)).toEqual(parseVersionFields(typed));
});

test("refuses the invalid fields of a new version", () => {
  expect(parseNewVersion({ ...typed, catalogNumber: "", key: "H" })).toEqual({
    ok: false,
    invalid: ["key"],
  });
  expect(parseNewVersion({ ...typed, catalogNumber: "0" })).toEqual({
    ok: false,
    invalid: ["catalogNumber"],
  });
});
