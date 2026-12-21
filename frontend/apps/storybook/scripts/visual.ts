// Compares the stories of the PR head with the same stories of the base, the merge-base of the head and main:
// docs/architecture/conventions/git.md#ci-的檢查
// test-results/base/ keeps the base's story list and screenshots, and CI keeps that folder in the Actions cache.
// Vitest's module graph decides which story files the change affects, as in `pnpm stories`.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { shotsOf } from "./screens.ts";

export type Story = Readonly<{ id: string; file: string }>;
type Outcome = Readonly<{
  id: string;
  /** The screenshots that differ from the base, and the file that shows each one now. */
  shots: readonly Readonly<{ name: string; actual: string }>[];
}>;
export type Result = Readonly<{
  base: string;
  checked: number;
  total: number;
  changed: readonly string[];
  added: readonly string[];
  deleted: readonly string[];
  errors: readonly string[];
}>;

const STORYBOOK_DIR = new URL("..", import.meta.url).pathname;
const REPO_DIR = resolve(STORYBOOK_DIR, "../../..");
const RESULTS = join(STORYBOOK_DIR, "test-results");
const BASE_DIR = join(RESULTS, "base");
const BASE_STORIES = join(BASE_DIR, "stories.json");
const LABEL = "ui-change";
const ACTUAL = "-actual.png";
const DIFF = "-diff.png";

export const storiesToCheck = (
  stories: readonly Story[],
  affected: readonly string[],
): readonly string[] =>
  stories.filter(({ file }) => affected.includes(file)).map(({ id }) => id);

const unique = (ids: readonly string[]): readonly string[] => [...new Set(ids)];

// A failed test with a screenshot differs from the base; a failed test without one could not render its story, nor
// could a story of the base without a screenshot. A new story has no base to differ from: it fails when it never
// renders the same way twice.
export const resultOf = ({
  base,
  head,
  baseIds,
  checked,
  failed,
  baseFailed,
}: Readonly<{
  base: string;
  head: readonly string[];
  baseIds: readonly string[];
  checked: number;
  failed: readonly Outcome[];
  baseFailed: readonly string[];
}>): Result => {
  const isChanged = ({ id, shots }: Outcome): boolean =>
    shots.length > 0 && baseIds.includes(id);
  return {
    base,
    checked,
    total: head.length,
    // A page has one test for each theme, so its ID can come twice.
    changed: unique(failed.filter(isChanged).map(({ id }) => id)),
    added: head.filter((id) => !baseIds.includes(id)),
    deleted: baseIds.filter((id) => !head.includes(id)),
    errors: unique([
      ...baseFailed,
      ...failed.filter((outcome) => !isChanged(outcome)).map(({ id }) => id),
    ]),
  };
};

export const problemsOf = (result: Result, labeled: boolean): string[] => [
  ...result.errors.map((id) => `the story could not be screenshotted: ${id}`),
  ...(labeled
    ? []
    : result.changed.map(
        (id) =>
          `the story looks different, and the PR lacks the label ${LABEL}: ${id}`,
      )),
];

const fromRepo = (path: string): string =>
  relative(REPO_DIR, resolve(STORYBOOK_DIR, path));

const readStories = (storybook: string): readonly Story[] => {
  const index: Readonly<{
    entries: Readonly<
      Record<
        string,
        Readonly<{
          id: string;
          type: string;
          importPath: string;
          tags: readonly string[];
        }>
      >
    >;
  }> = JSON.parse(
    readFileSync(join(storybook, "storybook-static/index.json"), "utf8"),
  );
  return (
    Object.values(index.entries)
      // The tag !test leaves out a story that shows other stories: src/board/Board.stories.tsx.
      .filter(({ type, tags }) => type === "story" && tags.includes("test"))
      .map(({ id, importPath }) => ({ id, file: fromRepo(importPath) }))
  );
};

const affectedStoryFiles = (base: string): readonly string[] => {
  const out = join(RESULTS, "affected.json");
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

type Report = Readonly<{
  suites: readonly Readonly<{
    specs: readonly Readonly<{
      title: string;
      ok: boolean;
      tests: readonly Readonly<{
        results: readonly Readonly<{
          errors: readonly unknown[];
          attachments: readonly Readonly<{ name: string; path?: string }>[];
        }>[];
      }>[];
    }>[];
  }>[];
}>;

/**
 * The failed stories of a run. A test that stopped early, such as by a timeout, left sizes unchecked, so it has no
 * shots. Playwright gives it the status of a difference, but each difference has one error and one -diff image, and
 * the stop adds an error without an image.
 */
export const outcomesOf = (report: Report): readonly Outcome[] =>
  report.suites
    .flatMap(({ specs }) => specs)
    .filter(({ ok }) => !ok)
    .map(({ title, tests }) => {
      const results = tests.flatMap((run) => run.results);
      const hasStopped = results.some(
        ({ errors, attachments }) =>
          errors.length !==
          attachments.filter(({ name }) => name.endsWith(DIFF)).length,
      );
      return {
        id: title.split(" ")[0] ?? title,
        shots: (hasStopped ? [] : results)
          .flatMap(({ attachments }) => attachments)
          .filter(({ name }) => name.endsWith(ACTUAL))
          .map(({ name, path = "" }) => ({
            name: name.slice(0, -ACTUAL.length),
            actual: path,
          })),
      };
    });

// Takes a screenshot of each story into the folder of expected screenshots that has none, and returns the failed ones.
const screenshot = (
  ids: readonly string[],
  storybookStatic: string,
  expected: string,
  output: string,
): readonly Outcome[] => {
  if (ids.length === 0) return [];
  spawnSync("pnpm", ["exec", "playwright", "test", "--project=visual"], {
    cwd: STORYBOOK_DIR,
    stdio: "inherit",
    env: {
      ...process.env,
      VISUAL_STORIES: JSON.stringify(ids),
      VISUAL_STATIC: storybookStatic,
      VISUAL_SNAPSHOTS: expected,
      VISUAL_OUTPUT: output,
    },
  });
  return outcomesOf(
    JSON.parse(readFileSync(join(output, "report.json"), "utf8")),
  );
};

const run = (command: string, args: readonly string[], cwd: string): void => {
  execFileSync(command, args, { cwd, stdio: "inherit" });
};

const shotFiles = (id: string): readonly string[] =>
  shotsOf(id).map(({ name }) => join(BASE_DIR, `${name}.png`));

const hasBase = (id: string): boolean => shotFiles(id).every(existsSync);

// The Board of the built Storybook shows these images: src/board/StoryFrame.tsx.
// A new story that never renders the same way twice also fails, and it has no image before the change.
export const publishChanges = (
  failed: readonly Outcome[],
  storybookStatic: string,
  expected: string,
): void => {
  const images = join(storybookStatic, "ui-changes");
  const shots = failed
    .flatMap((outcome) => outcome.shots)
    .filter(({ name }) => existsSync(join(expected, `${name}.png`)));
  mkdirSync(images, { recursive: true });
  shots.forEach(({ name, actual }) => {
    cpSync(join(expected, `${name}.png`), join(images, `${name}-before.png`));
    cpSync(actual, join(images, `${name}-after.png`));
  });
  writeFileSync(
    join(storybookStatic, "ui-changes.json"),
    JSON.stringify(shots.map(({ name }) => name)),
  );
};

const fillBase = (base: string, ids: readonly string[]): void => {
  const missing = (baseIds: readonly string[]): readonly string[] =>
    ids.filter((id) => baseIds.includes(id) && !hasBase(id));
  const cachedIds: readonly string[] | undefined = existsSync(BASE_STORIES)
    ? JSON.parse(readFileSync(BASE_STORIES, "utf8"))
    : undefined;
  if (cachedIds !== undefined && missing(cachedIds).length === 0) {
    console.log(`base ${base}: screenshots from the cache`);
    return;
  }
  const worktree = join(mkdtempSync(join(tmpdir(), "ui-base-")), "repo");
  try {
    run("git", ["worktree", "add", "--detach", worktree, base], REPO_DIR);
    run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], worktree);
    run("pnpm", ["--filter", "storybook", "build"], worktree);
    const storybook = join(worktree, "frontend/apps/storybook");
    const baseIds = readStories(storybook).map(({ id }) => id);
    mkdirSync(BASE_DIR, { recursive: true });
    writeFileSync(BASE_STORIES, JSON.stringify(baseIds));
    const shots = missing(baseIds);
    console.log(`base ${base}: taking ${shots.length} screenshots`);
    const failed = screenshot(
      shots,
      join(storybook, "storybook-static"),
      BASE_DIR,
      join(RESULTS, "base-run"),
    );
    failed
      .flatMap(({ id }) => shotFiles(id))
      .forEach((file) => rmSync(file, { force: true }));
  } finally {
    run("git", ["worktree", "remove", "--force", worktree], REPO_DIR);
  }
};

const cacheKeyOf = (prefix: string): string =>
  `${prefix}-${createHash("sha256")
    .update(readdirSync(BASE_DIR).sort().join("\n"))
    .digest("hex")
    .slice(0, 16)}`;

const appendOutput = (name: string, value: string): void => {
  const file = process.env["GITHUB_OUTPUT"];
  if (file !== undefined) appendFileSync(file, `${name}=${value}\n`);
};

if (import.meta.main) {
  const base = process.env["MERGE_BASE"] ?? "";
  if (base === "") {
    console.error("usage: MERGE_BASE=<commit> pnpm visual");
    process.exit(2);
  }
  const labeled = process.env["UI_CHANGE"] === "true";
  const stories = readStories(STORYBOOK_DIR);
  const ids = storiesToCheck(stories, affectedStoryFiles(base));
  console.log(`checking ${ids.length} of ${stories.length} stories`);
  const before = existsSync(BASE_DIR) ? readdirSync(BASE_DIR).length : 0;
  fillBase(base, ids);
  const baseIds: readonly string[] = JSON.parse(
    readFileSync(BASE_STORIES, "utf8"),
  );
  const expected = join(RESULTS, "expected");
  rmSync(expected, { recursive: true, force: true });
  mkdirSync(expected, { recursive: true });
  const baseFailed = ids.filter((id) => baseIds.includes(id) && !hasBase(id));
  ids
    .filter(hasBase)
    .flatMap(shotFiles)
    .forEach((file) => cpSync(file, join(expected, basename(file))));
  const failed = screenshot(
    ids.filter((id) => !baseFailed.includes(id)),
    join(STORYBOOK_DIR, "storybook-static"),
    expected,
    join(RESULTS, "head"),
  );
  publishChanges(failed, join(STORYBOOK_DIR, "storybook-static"), expected);
  const result = resultOf({
    base,
    head: stories.map(({ id }) => id),
    baseIds,
    checked: ids.length,
    failed,
    baseFailed,
  });
  writeFileSync(join(RESULTS, "ui-result.json"), JSON.stringify(result));
  if (readdirSync(BASE_DIR).length !== before)
    appendOutput(
      "cache-key",
      cacheKeyOf(process.env["CACHE_PREFIX"] ?? "ui-base"),
    );
  const problems = problemsOf(result, labeled);
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length === 0 ? 0 : 1;
}
