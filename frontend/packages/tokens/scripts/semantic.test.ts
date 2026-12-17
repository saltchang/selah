import { expect, it } from "vitest";
import semantic from "../tokens/semantic.json" with { type: "json" };

it("makes radius-button half of hit-min, so a one-line button is a pill", () => {
  expect(semantic.radius.button.$value.value * 2).toBe(
    semantic.spacing["hit-min"].$value.value,
  );
});
