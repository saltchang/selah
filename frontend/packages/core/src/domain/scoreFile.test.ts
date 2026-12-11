import { expect, test } from "vitest";
import { isReadable } from "./scoreFile";

const file = { id: "f1", scoreType: "staff", size: 1 } as const;

test("the score reader shows a PDF score file", () => {
  expect(isReadable({ ...file, format: "pdf" })).toBe(true);
});

test("the score reader does not show a format it does not know", () => {
  expect(isReadable({ ...file, format: "musicxml" })).toBe(false);
});
