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
import { join, relative, resolve } from "node:path";

export type Story = Readonly<{ id: string; file: string }>;
type Outcome = Readonly<{ id: string; screenshot: boolean }>;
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

export const storiesToCheck = (
  stories: readonly Story[],
  affected: readonly string[],
): readonly string[] =>
  stories.filter(({ file }) => affected.includes(file)).map(({ id }) => id);

// A failed test with a screenshot differs from the base; a failed test without one could not render its story, nor
// could a story of the base without a screenshot.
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
}>): Result => ({
  base,
  checked,
  total: head.length,
  changed: failed.filter(({ screenshot }) => screenshot).map(({ id }) => id),
  added: head.filter((id) => !baseIds.includes(id)),
  deleted: baseIds.filter((id) => !head.includes(id)),
  errors: [
    ...baseFailed,
    ...failed.filter(({ screenshot }) => !screenshot).map(({ id }) => id),
  ],
});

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
      Record<string, Readonly<{ id: string; type: string; importPath: string }>>
    >;
  }> = JSON.parse(
    readFileSync(join(storybook, "storybook-static/index.json"), "utf8"),
  );
  return Object.values(index.entries)
    .filter(({ type }) => type === "story")
    .map(({ id, importPath }) => ({ id, file: fromRepo(importPath) }));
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
          attachments: readonly Readonly<{ name: string }>[];
        }>[];
      }>[];
    }>[];
  }>[];
}>;

// Takes a screenshot of each story into the folder of expected screenshots that has none, and returns the failed ones.
const screenshot = (
  ids: readonly string[],
  storybookStatic: string,
  expected: string,
  output: string,
): readonly Outcome[] => {
  if (ids.length === 0) return [];
  spawnSync("pnpm", ["exec", "playwright", "test", "stories.spec.ts"], {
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
  const report: Report = JSON.parse(
    readFileSync(join(output, "report.json"), "utf8"),
  );
  return report.suites
    .flatMap(({ specs }) => specs)
    .filter(({ ok }) => !ok)
    .map(({ title, tests }) => ({
      id: title,
      screenshot: tests
        .flatMap(({ results }) => results)
        .flatMap(({ attachments }) => attachments)
        .some(({ name }) => name === `${title}-actual.png`),
    }));
};

// Only on the head: the Storybook of the base has the base's Button, but the page loads the CSS of the head.
const plainHtmlProblems = (): readonly string[] =>
  spawnSync("pnpm", ["exec", "playwright", "test", "plain-html.spec.ts"], {
    cwd: STORYBOOK_DIR,
    stdio: "inherit",
  }).status === 0
    ? []
    : ["a component on the plain HTML page looks different from its story"];

const run = (command: string, args: readonly string[], cwd: string): void => {
  execFileSync(command, args, { cwd, stdio: "inherit" });
};

const fillBase = (base: string, ids: readonly string[]): void => {
  const missing = (baseIds: readonly string[]): readonly string[] =>
    ids.filter(
      (id) => baseIds.includes(id) && !existsSync(join(BASE_DIR, `${id}.png`)),
    );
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
    failed.forEach(({ id }) =>
      rmSync(join(BASE_DIR, `${id}.png`), { force: true }),
    );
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
  const shot = (id: string): boolean => existsSync(join(BASE_DIR, `${id}.png`));
  const baseFailed = ids.filter((id) => baseIds.includes(id) && !shot(id));
  ids
    .filter(shot)
    .forEach((id) =>
      cpSync(join(BASE_DIR, `${id}.png`), join(expected, `${id}.png`)),
    );
  const failed = screenshot(
    ids.filter((id) => !baseFailed.includes(id)),
    join(STORYBOOK_DIR, "storybook-static"),
    expected,
    join(RESULTS, "head"),
  );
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
  const problems = [...problemsOf(result, labeled), ...plainHtmlProblems()];
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length === 0 ? 0 : 1;
}
