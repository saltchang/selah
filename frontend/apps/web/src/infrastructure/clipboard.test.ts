import { afterEach, expect, test, vi } from "vitest";
import { copyText } from "./clipboard";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("copies the text", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal("navigator", { clipboard: { writeText } });

  expect(await copyText("link")).toBe(true);
  expect(writeText).toHaveBeenCalledWith("link");
});

test.each([
  ["refuses", { writeText: () => Promise.reject(new Error("refused")) }],
  ["has no clipboard", undefined],
])(
  "says that nothing was copied when the browser %s",
  async (_reason: string, clipboard: unknown) => {
    vi.stubGlobal("navigator", { clipboard });

    expect(await copyText("link")).toBe(false);
  },
);
