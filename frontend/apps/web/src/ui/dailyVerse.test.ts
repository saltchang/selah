import { expect, test } from "vitest";
import { verseOf } from "./dailyVerse";

const day = (date: number, hour = 0) =>
  verseOf(new Date(2026, 0, date, hour)).reference;

test("keeps the verse from the start to the end of the member's day", () => {
  expect(day(1, 23)).toBe(day(1));
});

test("shows every verse once before the first one comes back", () => {
  const month = Array.from({ length: 31 }, (_, index) => day(index + 1));

  expect(new Set(month).size).toBe(31);
  expect(day(32)).toBe(day(1));
});
