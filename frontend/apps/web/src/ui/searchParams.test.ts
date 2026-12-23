import { noFilters, searchFor, type BpmRange } from "@selah/core/domain/search";
import { expect, test } from "vitest";
import {
  paramsOf,
  parseSearch,
  queryOf,
  stringifySearch,
} from "./searchParams";

const query = {
  text: "216",
  type: "work" as const,
  filters: {
    keys: ["Eb", "F#m"],
    timeSignatures: ["6/8"],
    languages: ["zh-Hant"],
    themes: ["恩典, 救恩", "100%"],
    scoreTypes: ["chord"],
    bpm: { min: 60, max: 90 },
  },
};

test("a URL gives back the search that it was made from", () => {
  const url = stringifySearch(paramsOf(query));

  expect(new URLSearchParams(url).getAll("key")).toEqual(["Eb", "F#m"]);
  expect(new URLSearchParams(url).get("bpm")).toBe("60-90");
  expect(queryOf(parseSearch(url))).toEqual(query);
});

test("a search for a text alone has no other parameter, and an empty one has none", () => {
  expect(stringifySearch(paramsOf(searchFor("a b")))).toBe("?q=a+b");
  expect(stringifySearch(paramsOf(searchFor("")))).toBe("");
});

test.each([
  ["60-", { min: 60, max: null }],
  ["-90", { min: null, max: 90 }],
  ["90-60", { min: 90, max: 60 }],
  ["-", null],
  ["fast", null],
  ["-60-90", null],
])("reads the beats per minute %s", (bpm: string, range: BpmRange | null) => {
  expect(queryOf({ bpm }).filters.bpm).toEqual(range);
  if (range !== null) expect(paramsOf(queryOf({ bpm })).bpm).toBe(bpm);
});

test("leaves out blank and repeated values and an unknown type", () => {
  expect(
    queryOf(parseSearch("?q=+&type=album&key=D&key=&key=+D&other=1")),
  ).toEqual({ ...searchFor(""), filters: { ...noFilters, keys: ["D"] } });
});
