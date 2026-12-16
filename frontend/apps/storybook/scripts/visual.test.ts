import { describe, expect, it } from "vitest";
import { orphanedBaselines, storiesToCheck } from "./visual.ts";

const stories = [
  {
    id: "button--primary",
    file: "frontend/packages/ui/src/Button.stories.tsx",
  },
  { id: "button--ghost", file: "frontend/packages/ui/src/Button.stories.tsx" },
  { id: "icon--decorative", file: "frontend/packages/ui/src/Icon.stories.tsx" },
];
const baselines = ["button--primary", "button--ghost", "icon--decorative"];

describe("storiesToCheck", () => {
  it("checks every story of a story file that the change affects", () => {
    expect(
      storiesToCheck({
        stories,
        baselines,
        changed: ["frontend/packages/ui/src/Button.tsx"],
        affected: ["frontend/packages/ui/src/Button.stories.tsx"],
      }),
    ).toEqual(["button--primary", "button--ghost"]);
  });

  it("checks a story whose baseline changed", () => {
    expect(
      storiesToCheck({
        stories,
        baselines,
        changed: [
          "frontend/apps/storybook/visual/baselines/icon--decorative.png",
        ],
        affected: [],
      }),
    ).toEqual(["icon--decorative"]);
  });

  it("checks a story that has no baseline", () => {
    expect(
      storiesToCheck({
        stories,
        baselines: ["button--primary", "button--ghost"],
        changed: [],
        affected: [],
      }),
    ).toEqual(["icon--decorative"]);
  });

  it("checks every story when the visual comparison itself changes", () => {
    expect(
      storiesToCheck({
        stories,
        baselines,
        changed: ["frontend/apps/storybook/playwright.config.ts"],
        affected: [],
      }),
    ).toEqual(["button--primary", "button--ghost", "icon--decorative"]);
  });

  it.each([".github/workflows/ci.yml", "pnpm-lock.yaml"])(
    "checks every story when %s changes, since it can change the browser or a dependency that renders",
    (file) => {
      expect(
        storiesToCheck({ stories, baselines, changed: [file], affected: [] }),
      ).toEqual(["button--primary", "button--ghost", "icon--decorative"]);
    },
  );

  it("checks no story when the change affects none", () => {
    expect(
      storiesToCheck({
        stories,
        baselines,
        changed: ["backend/src/lib.rs"],
        affected: [],
      }),
    ).toEqual([]);
  });
});

describe("orphanedBaselines", () => {
  it("lists the baselines of stories that no longer exist", () => {
    expect(orphanedBaselines(stories, [...baselines, "card--default"])).toEqual(
      ["card--default"],
    );
  });
});
