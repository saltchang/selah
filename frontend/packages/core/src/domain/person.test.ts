import { expect, test } from "vitest";
import {
  byRole,
  hasPersonNamed,
  parsePersonFields,
  rolesOf,
  type CreditRole,
} from "./person";

test("trims the name of a person", () => {
  expect(parsePersonFields({ name: " 示範作者 " })).toEqual({
    ok: true,
    value: { name: "示範作者" },
  });
});

test.each(["", "  ", "a".repeat(201), "a\nb"])(
  "refuses the name %j",
  (name) => {
    expect(parsePersonFields({ name })).toEqual({
      ok: false,
      invalid: ["name"],
    });
  },
);

test("accepts a name of 200 characters", () => {
  expect(parsePersonFields({ name: "🎵".repeat(200) }).ok).toBe(true);
});

test("credits a work for its text and music, and a version for its own", () => {
  expect(rolesOf({ kind: "musicWork", id: "w1" })).toEqual([
    "lyricist",
    "composer",
  ]);
  expect(rolesOf({ kind: "version", id: "v1" })).toEqual([
    "translator",
    "arranger",
  ]);
});

test("groups credits by role in the order of the roles", () => {
  const credit = (role: CreditRole, id: string) => ({ role, id });
  const composer = credit("composer", "1");
  const lyricists = [credit("lyricist", "2"), credit("lyricist", "3")];

  expect(byRole([composer, ...lyricists])).toEqual([
    { role: "lyricist", credits: lyricists },
    { role: "composer", credits: [composer] },
  ]);
});

test("finds only a person with the whole name that the editor typed", () => {
  const people = [{ id: "p1", name: "Café" }];

  expect(hasPersonNamed(people, " Cafe\u0301 ")).toBe(true);
  expect(hasPersonNamed(people, "Caf")).toBe(false);
});
