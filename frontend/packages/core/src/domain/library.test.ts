import { expect, test } from "vitest";
import { parseMusicWorkFields, worksTitled } from "./library";

const typed = {
  title: "Amazing Grace",
  subtitle: "奇異恩典",
  year: "1779",
  background: "John Newton\n\nOlney",
  interpretation: "Grace",
};

test("reads the five fields that a member typed", () => {
  expect(parseMusicWorkFields(typed)).toEqual({
    ok: true,
    value: { ...typed, year: 1779 },
  });
});

test("reads an empty or blank field as null", () => {
  const blank = {
    subtitle: "",
    year: " ",
    background: "\n",
    interpretation: "",
  };

  expect(parseMusicWorkFields({ ...typed, ...blank })).toEqual({
    ok: true,
    value: {
      title: "Amazing Grace",
      subtitle: null,
      year: null,
      background: null,
      interpretation: null,
    },
  });
});

test("trims a field, ends its lines with \\n and composes its characters", () => {
  const result = parseMusicWorkFields({
    ...typed,
    title: "  Cafe\u0301 ",
    background: "one\r\n\ttwo\tthree\r\n",
  });

  expect(result).toMatchObject({
    ok: true,
    value: { title: "Caf\u00e9", background: "one\n two three" },
  });
});

test.each([
  ["title", "𠮷".repeat(200)],
  ["title", "e\u0301".repeat(200)],
  ["subtitle", "a".repeat(200)],
  ["year", "1"],
  ["year", "9999"],
  ["background", "a".repeat(10_000)],
  ["interpretation", "a".repeat(10_000)],
])("accepts the %s at its limit", (field, text) => {
  expect(parseMusicWorkFields({ ...typed, [field]: text }).ok).toBe(true);
});

test.each([
  ["title", ""],
  ["title", "a".repeat(201)],
  ["title", "a\u0007b"],
  ["subtitle", "a".repeat(201)],
  ["subtitle", "a\nb"],
  ["year", "0"],
  ["year", "10000"],
  ["year", "-1"],
  ["year", "1779.5"],
  ["year", "1e3"],
  ["background", "a".repeat(10_001)],
  ["background", "a\u0007b"],
  ["interpretation", "a".repeat(10_001)],
])("refuses the %s %j", (field, text) => {
  expect(parseMusicWorkFields({ ...typed, [field]: text })).toEqual({
    ok: false,
    invalid: [field],
  });
});

test("names every invalid field in the order of the form", () => {
  expect(parseMusicWorkFields({ ...typed, year: "x", title: "" })).toEqual({
    ok: false,
    invalid: ["title", "year"],
  });
});

test("finds the works with the whole title, without regard to case and outer spaces", () => {
  const works = ["Amazing Grace", "Grace", "amazing grace"].map((title) => ({
    title,
  }));

  expect(worksTitled(works, " amazing Grace ")).toEqual([
    { title: "Amazing Grace" },
    { title: "amazing grace" },
  ]);
  expect(worksTitled(works, "Amazing")).toEqual([]);
});
