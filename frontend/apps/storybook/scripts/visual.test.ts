import { describe, expect, it } from "vitest";
import {
  mergeResults,
  outcomesOf,
  problemsOf,
  resultOf,
  shardOf,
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

describe("shardOf", () => {
  it("puts every story in one shard", () => {
    expect(shardOf(stories, { index: 1, total: 2 })).toEqual([
      "button--primary",
      "icon--decorative",
    ]);
    expect(shardOf(stories, { index: 2, total: 2 })).toEqual(["button--ghost"]);
  });
});

describe("mergeResults", () => {
  const part = {
    base: "abc",
    checked: 2,
    total: 3,
    changed: ["button--primary"],
    added: ["card--default"],
    deleted: ["icon--old"],
    errors: [],
    shards: 2,
  };

  it("joins the stories of every shard, and keeps the added and deleted ones once", () => {
    expect(
      mergeResults([
        part,
        { ...part, checked: 1, changed: [], errors: ["button--ghost"] },
      ]),
    ).toEqual({
      base: "abc",
      checked: 3,
      total: 3,
      changed: ["button--primary"],
      added: ["card--default"],
      deleted: ["icon--old"],
      errors: ["button--ghost"],
    });
  });

  it("fails when a shard has no result", () => {
    expect(() => mergeResults([part])).toThrow("1 of 2 shards have a result");
    expect(() => mergeResults([])).toThrow("0 of the shards have a result");
  });
});

describe("resultOf", () => {
  const result = resultOf({
    base: "abc",
    head: ["button--primary", "button--ghost", "card--default"],
    baseIds: ["button--primary", "button--ghost", "icon--decorative"],
    checked: 3,
    failed: [
      {
        id: "button--primary",
        shots: [{ name: "button--primary", actual: "a.png" }],
      },
      { id: "button--ghost", shots: [] },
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

  it("lists a story without a screenshot of the base or the head as an error", () => {
    expect(result.errors).toEqual(["card--disabled", "button--ghost"]);
  });

  it("lists the stories that only the head has as added", () => {
    expect(result.added).toEqual(["card--default"]);
  });

  it("lists the stories that only the base has as deleted", () => {
    expect(result.deleted).toEqual(["icon--decorative"]);
  });

  it("counts the checked stories of all the head's stories", () => {
    expect([result.checked, result.total]).toEqual([3, 3]);
  });
});

describe("outcomesOf", () => {
  const reportOf = (errors: readonly string[], images: readonly string[]) => ({
    errors: [],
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
                    attachments: images.map((name) => ({
                      name: `${name}.png`,
                      path: `out/${name}.png`,
                    })),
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
    expect(
      outcomesOf(reportOf(["a differs"], ["a-expected", "a-actual", "a-diff"])),
    ).toEqual([
      {
        id: "pages-signin--default",
        shots: [{ name: "a", actual: "out/a-actual.png" }],
      },
    ]);
  });

  it("lists no screenshot of a story that stopped after a difference", () => {
    expect(
      outcomesOf(
        reportOf(
          ["a differs", "timeout"],
          ["a-expected", "a-actual", "a-diff"],
        ),
      ),
    ).toEqual([{ id: "pages-signin--default", shots: [] }]);
  });

  it("lists no screenshot of a story that never renders the same way twice", () => {
    expect(
      outcomesOf(reportOf(["a differs"], ["a-previous", "a-actual", "a-diff"])),
    ).toEqual([{ id: "pages-signin--default", shots: [] }]);
  });

  it("fails when Playwright stopped before it ran the stories", () => {
    expect(() =>
      outcomesOf({
        suites: [],
        errors: [{ message: "config.webServer was not able to start" }],
      }),
    ).toThrow("config.webServer was not able to start");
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
