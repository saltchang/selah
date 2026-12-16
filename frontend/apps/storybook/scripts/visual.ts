// Compares stories with their baselines in visual/baselines/: docs/architecture/conventions/git.md#ci-的檢查
// With BASE_SHA, it screenshots only the stories that the change since BASE_SHA affects, and the stories without a
// baseline. Vitest's module graph decides which story files a change affects, as in `pnpm stories`.
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
} from "node:fs";
import { basename, join, relative, resolve } from "node:path";

export type Story = Readonly<{ id: string; file: string }>;

const STORYBOOK_DIR = new URL("..", import.meta.url).pathname;
const REPO_DIR = resolve(STORYBOOK_DIR, "../../..");
const BASELINE_DIR = "frontend/apps/storybook/visual/baselines";
// ci.yml pins the Playwright container that takes the screenshots, and pnpm-lock.yaml pins every dependency that renders.
const TOOLING = new Set([
  ".github/workflows/ci.yml",
  "pnpm-lock.yaml",
  "frontend/apps/storybook/playwright.config.ts",
  "frontend/apps/storybook/visual/stories.spec.ts",
  "frontend/apps/storybook/scripts/story.ts",
  "frontend/apps/storybook/scripts/visual.ts",
]);

export const storiesToCheck = ({
  stories,
  baselines,
  changed,
  affected,
}: Readonly<{
  stories: readonly Story[];
  baselines: readonly string[];
  changed: readonly string[];
  affected: readonly string[];
}>): readonly string[] => {
  const all = changed.some((file) => TOOLING.has(file));
  const changedBaselines = new Set(
    changed
      .filter((file) => file.startsWith(`${BASELINE_DIR}/`))
      .map((file) => basename(file, ".png")),
  );
  return stories
    .filter(
      ({ id, file }) =>
        all ||
        affected.includes(file) ||
        changedBaselines.has(id) ||
        !baselines.includes(id),
    )
    .map(({ id }) => id);
};

export const orphanedBaselines = (
  stories: readonly Story[],
  baselines: readonly string[],
): readonly string[] =>
  baselines.filter((id) => !stories.some((story) => story.id === id));

const fromRepo = (path: string): string =>
  relative(REPO_DIR, resolve(STORYBOOK_DIR, path));

const readStories = (): readonly Story[] => {
  const index: Readonly<{
    entries: Readonly<
      Record<string, Readonly<{ id: string; type: string; importPath: string }>>
    >;
  }> = JSON.parse(
    readFileSync(join(STORYBOOK_DIR, "storybook-static/index.json"), "utf8"),
  );
  return Object.values(index.entries)
    .filter(({ type }) => type === "story")
    .map(({ id, importPath }) => ({ id, file: fromRepo(importPath) }));
};

const affectedStoryFiles = (base: string): readonly string[] => {
  const out = join(STORYBOOK_DIR, "test-results/affected.json");
  execFileSync(
    "pnpm",
    [
      "exec",
      "vitest",
      "list",
      "--project",
      "storybook",
      "--filesOnly",
      "--changed",
      base,
      `--json=${out}`,
    ],
    { cwd: STORYBOOK_DIR, stdio: "ignore" },
  );
  const files: readonly Readonly<{ file: string }>[] = JSON.parse(
    readFileSync(out, "utf8"),
  );
  return files.map(({ file }) => fromRepo(file));
};

// Playwright writes <id>-actual.png for each story that differs from its baseline, and writes the baseline of a story
// that has none. Both go to test-results/baselines/, which CI uploads for the baselines of the PR.
const collectScreenshots = (missing: readonly string[]): void => {
  const out = join(STORYBOOK_DIR, "test-results/baselines");
  mkdirSync(out, { recursive: true });
  globSync("test-results/*/*-actual.png", { cwd: STORYBOOK_DIR }).forEach(
    (file) =>
      cpSync(
        join(STORYBOOK_DIR, file),
        join(out, basename(file).replace(/-actual\.png$/, ".png")),
      ),
  );
  missing
    .map((id) => join(REPO_DIR, BASELINE_DIR, `${id}.png`))
    .filter((file) => existsSync(file))
    .forEach((file) => renameSync(file, join(out, basename(file))));
};

if (import.meta.main) {
  const base = process.env["BASE_SHA"];
  const stories = readStories();
  const baselines = readdirSync(join(REPO_DIR, BASELINE_DIR))
    .filter((file) => file.endsWith(".png"))
    .map((file) => basename(file, ".png"));
  const ids =
    base === undefined || base === ""
      ? stories.map(({ id }) => id)
      : storiesToCheck({
          stories,
          baselines,
          changed: execFileSync("git", ["diff", "--name-only", base], {
            cwd: REPO_DIR,
            encoding: "utf8",
          })
            .split("\n")
            .filter((file) => file !== ""),
          affected: affectedStoryFiles(base),
        });
  const orphaned = orphanedBaselines(stories, baselines);
  const missing = stories
    .map(({ id }) => id)
    .filter((id) => !baselines.includes(id));
  orphaned.forEach((id) =>
    console.error(`baseline without a story: ${BASELINE_DIR}/${id}.png`),
  );
  missing.forEach((id) => console.error(`story without a baseline: ${id}`));
  console.log(`checking ${ids.length} of ${stories.length} stories`);
  const compared =
    ids.length === 0 ||
    spawnSync("pnpm", ["exec", "playwright", "test"], {
      cwd: STORYBOOK_DIR,
      stdio: "inherit",
      env: { ...process.env, VISUAL_STORIES: JSON.stringify(ids) },
    }).status === 0;
  collectScreenshots(missing);
  process.exitCode =
    compared && orphaned.length === 0 && missing.length === 0 ? 0 : 1;
}
