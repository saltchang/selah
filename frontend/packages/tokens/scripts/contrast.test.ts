import { describe, expect, it } from "vitest";
import {
  type ContrastRule,
  contrastFailures,
  contrastRatio,
  themeContrastFailures,
} from "./contrast.ts";

const rule = (overrides: Partial<ContrastRule> = {}): ContrastRule => ({
  foreground: "ink-faint",
  min: 3,
  backgrounds: ["card"],
  overlays: ["pressed"],
  ...overrides,
});

describe("contrastRatio", () => {
  it("is 21 for black on white", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  it("composites a translucent background over the one below", () => {
    expect(contrastRatio("#000000", "rgba(0, 0, 0, 0.5)", "#ffffff")).toBe(
      contrastRatio("#000000", "rgb(127.5, 127.5, 127.5)"),
    );
  });
});

describe("themeContrastFailures", () => {
  const colors = {
    "ink-faint": "#777d92",
    card: "#ffffff",
    pressed: "rgba(26, 44, 91, 0.08)",
  };

  it("passes a pair above its minimum", () => {
    expect(themeContrastFailures("light", colors, [rule()])).toEqual([]);
  });

  it("names the pair and theme of a text color below 4.5:1", () => {
    expect(
      themeContrastFailures("light", colors, [rule({ min: 4.5 })]),
    ).toEqual([
      "ink-faint on card (light theme): 4.09:1, needs at least 4.5:1",
      "ink-faint on card with pressed (light theme): 3.53:1, needs at least 4.5:1",
    ]);
  });

  it("names the state when the pair fails only with an overlay", () => {
    const failures = themeContrastFailures(
      "light",
      { ...colors, "ink-faint": "#8f94a6", pressed: "rgba(26, 44, 91, 0.2)" },
      [rule()],
    );
    expect(failures).toEqual([
      "ink-faint on card with pressed (light theme): 2.05:1, needs at least 3:1",
    ]);
  });

  it("reports a token the rule names that has no value", () => {
    expect(
      themeContrastFailures("dark", colors, [rule({ backgrounds: ["paper"] })]),
    ).toEqual([
      "ink-faint on paper (dark theme): paper has no color value",
      "ink-faint on paper with pressed (dark theme): paper has no color value",
    ]);
  });
});

describe("contrastFailures", () => {
  it("passes the tokens in tokens/*.json", async () => {
    expect(await contrastFailures()).toEqual([]);
  });

  it("names the theme when only the dark value fails", async () => {
    const failures = await contrastFailures({
      dark: { "ink-faint": "#4a4c58" },
    });
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.every((failure) => failure.includes("(dark theme)"))).toBe(
      true,
    );
    expect(failures[0]).toMatch(/^ink-faint on paper \(dark theme\)/u);
  });
});
