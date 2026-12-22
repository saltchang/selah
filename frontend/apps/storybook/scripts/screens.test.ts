import { describe, expect, it } from "vitest";
import { screens, shotsOf } from "./screens.ts";

describe("shotsOf", () => {
  it("takes one screenshot of a component story", () => {
    expect(shotsOf("button--primary").map(({ name }) => name)).toEqual([
      "button--primary",
    ]);
  });

  it("takes a page at the narrowest and widest width of each screen in each theme", () => {
    const names = shotsOf("pages-signin--default").map(({ name }) => name);
    expect(new Set(names).size).toBe(screens.length * 2 * 2);
    expect(names).toContain("pages-signin--default-320-light");
    expect(names).toContain("pages-signin--default-2560-dark");
  });
});
