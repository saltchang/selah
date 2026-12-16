import { describe, expect, it } from "vitest";
import base from "../tokens/base.json" with { type: "json" };

type Color = Readonly<{ components: readonly number[]; hex: string }>;

const colors = (group: object): readonly Color[] =>
  Object.entries(group).flatMap(([key, child]: readonly [string, object]) => {
    if (key.startsWith("$")) return [];
    if ("$value" in child) return [Object(child.$value)];
    return colors(child);
  });

const hexOf = ({ components }: Color): string =>
  `#${components
    .map((component) =>
      Math.round(component * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

describe("base.json", () => {
  it("gives each color the same value in components, which the build reads, and in hex", () => {
    const mismatches = colors(base.palette).filter(
      (color) => hexOf(color) !== color.hex,
    );
    expect(mismatches).toEqual([]);
  });
});
