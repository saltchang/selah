import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  outcomesOf,
  problemsOf,
  publishChanges,
  resultOf,
  storiesToCheck,
} from "./visual.ts";

const stories = [
  {
    id: "button--primary",
    file: "frontend/packages/ui/src/Button.stories.tsx",
  },
  { id: "button--ghost", file: "frontend/packages/ui/src/Button.stories.tsx" },
  { id: "icon--decorative", file: "frontend/packages/ui/src/Icon.stories.tsx" },
];

describe("storiesToCheck", () => {
  it("checks every story of a story file that the change affects", () => {
    expect(
      storiesToCheck(stories, ["frontend/packages/ui/src/Button.stories.tsx"]),
    ).toEqual(["button--primary", "button--ghost"]);
  });

  it("checks no story when the change affects no story file", () => {
    expect(storiesToCheck(stories, [])).toEqual([]);
  });
});

describe("resultOf", () => {
  const result = resultOf({
    base: "abc",
    head: [
      "button--primary",
      "button--ghost",
      "card--default",
      "pages-signin--default",
    ],
    baseIds: [
      "button--primary",
      "button--ghost",
      "icon--decorative",
      "pages-signin--default",
    ],
    checked: 3,
    failed: [
      {
        id: "button--primary",
        shots: [{ name: "button--primary", actual: "a.png" }],
      },
      { id: "button--ghost", shots: [] },
      {
        id: "card--default",
        shots: [{ name: "card--default", actual: "a.png" }],
      },
      ...["light", "dark"].map((theme) => ({
        id: "pages-signin--default",
        shots: [
          { name: `pages-signin--default-320-${theme}`, actual: "a.png" },
        ],
      })),
    ],
    baseFailed: ["card--disabled"],
  });

  it("lists a failed story with a screenshot as changed, and a page once for both themes", () => {
    expect(result.changed).toEqual([
      "button--primary",
      "pages-signin--default",
    ]);
  });

  it("lists a story without a screenshot of the base or the head, and a new story that never renders the same way twice, as an error", () => {
    expect(result.errors).toEqual([
      "card--disabled",
      "button--ghost",
      "card--default",
    ]);
  });

  it("lists the stories that only the head has as added", () => {
    expect(result.added).toEqual(["card--default"]);
  });

  it("lists the stories that only the base has as deleted", () => {
    expect(result.deleted).toEqual(["icon--decorative"]);
  });

  it("counts the checked stories of all the head's stories", () => {
    expect([result.checked, result.total]).toEqual([3, 4]);
  });
});

describe("outcomesOf", () => {
  const reportOf = (...errors: readonly string[]) => ({
    suites: [
      {
        specs: [
          {
            title: "pages-signin--default dark",
            ok: false,
            tests: [
              {
                results: [
                  {
                    errors,
                    attachments: [
                      { name: "a-actual.png", path: "a.png" },
                      { name: "a-diff.png", path: "d.png" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  });

  it("lists the screenshots of a story that differs", () => {
    expect(outcomesOf(reportOf("a differs"))).toEqual([
      { id: "pages-signin--default", shots: [{ name: "a", actual: "a.png" }] },
    ]);
  });

  it("lists no screenshot of a story that stopped after a difference", () => {
    expect(outcomesOf(reportOf("a differs", "timeout"))).toEqual([
      { id: "pages-signin--default", shots: [] },
    ]);
  });
});

describe("publishChanges", () => {
  it("leaves out a new story, which has no image before the change", () => {
    const dir = mkdtempSync(join(tmpdir(), "selah-visual-"));
    try {
      const expected = join(dir, "expected");
      const actual = join(dir, "actual.png");
      mkdirSync(expected);
      writeFileSync(join(expected, "old.png"), "before");
      writeFileSync(actual, "after");
      publishChanges(
        ["old", "new"].map((name) => ({ id: name, shots: [{ name, actual }] })),
        dir,
        expected,
      );
      expect(
        JSON.parse(readFileSync(join(dir, "ui-changes.json"), "utf8")),
      ).toEqual(["old"]);
      expect(readdirSync(join(dir, "ui-changes")).toSorted()).toEqual([
        "old-after.png",
        "old-before.png",
      ]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe("problemsOf", () => {
  const result = {
    base: "abc",
    checked: 2,
    total: 3,
    changed: ["button--primary"],
    added: ["card--default"],
    deleted: ["icon--decorative"],
    errors: [],
  };

  it("fails a changed story when the PR lacks the label", () => {
    expect(problemsOf(result, false)).toEqual([
      "the story looks different, and the PR lacks the label ui-change: button--primary",
    ]);
  });

  it("passes a changed, added or deleted story when the PR has the label", () => {
    expect(problemsOf(result, true)).toEqual([]);
  });

  it("fails a story that could not be screenshotted even with the label", () => {
    expect(problemsOf({ ...result, errors: ["button--ghost"] }, true)).toEqual([
      "the story could not be screenshotted: button--ghost",
    ]);
  });
});
