import { describe, expect, it } from "vitest";
import { tailwindCss } from "./css.ts";

describe("tailwindCss", () => {
  it("gives each duration token a duration class, such as duration-base", () => {
    const css = tailwindCss([
      { name: "duration-base", type: "duration", value: "0.28s" },
    ]);
    expect(css).toContain("--transition-duration-base: var(--duration-base);");
  });
});
