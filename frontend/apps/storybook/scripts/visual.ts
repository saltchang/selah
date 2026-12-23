// Compares the stories of the PR head with the same stories of the base, the merge-base of the head and main:
// docs/architecture/conventions/git.md#ci-的檢查
// test-results/base/ keeps the base's story list and screenshots, and CI keeps that folder in the Actions cache.
// CI runs the step compare in several jobs, each with a shard of the stories, and the step merge in ui-check. Without a
// step, both run.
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
type Shard = Readonly<{ index: number; total: number }>;
type Part = Result & Readonly<{ shards: number }>;

const STORYBOOK_DIR = new URL("..", import.meta.url).pathname;
const REPO_DIR = resolve(STORYBOOK_DIR, "../../..");
const RESULTS = join(STORYBOOK_DIR, "test-results");
const BASE_DIR = join(RESULTS, "base");
const PARTS = join(RESULTS, "parts");
const BASE_STORIES = join(BASE_DIR, "stories.json");
const LABEL = "ui-change";
const ACTUAL = "-actual.png";
const DIFF = "-diff.png";
const PREVIOUS = "-previous.png";

export const storiesToCheck = (
  stories: readonly Story[],
  affected: readonly string[],
): readonly string[] =>
  stories.filter(({ file }) => affected.includes(file)).map(({ id }) => id);

// The place in the list of every story, not of the affected ones, picks the shard, so a story keeps its shard, and with
// it the cache of its base screenshots, when a later commit affects other stories.
export const shardOf = (
  stories: readonly Story[],
  { index, total }: Shard,
): readonly string[] =>
  stories
    .filter((_, position) => position % total === index - 1)
    .map(({ id }) => id);

const unique = (ids: readonly string[]): readonly string[] => [...new Set(ids)];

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
  // A page has one test for each theme, so its ID can come twice.
  changed: unique(
    failed.filter(({ shots }) => shots.length > 0).map(({ id }) => id),
  ),
  added: head.filter((id) => !baseIds.includes(id)),
  deleted: baseIds.filter((id) => !head.includes(id)),
  errors: unique([
    ...baseFailed,
    ...failed.filter(({ shots }) => shots.length === 0).map(({ id }) => id),
  ]),
});

/** One result from the results of every shard. A missing shard is an error, so its stories never count as checked. */
export const mergeResults = (parts: readonly Part[]): Result => {
  const [first] = parts;
  if (first === undefined || parts.length !== first.shards)
    throw new Error(
      `${parts.length} of ${first?.shards ?? "the"} shards have a result`,
    );
  return {
    base: first.base,
    checked: parts.reduce((sum, { checked }) => sum + checked, 0),
    total: first.total,
    changed: parts.flatMap(({ changed }) => changed).sort(),
    added: first.added,
    deleted: first.deleted,
    errors: parts.flatMap(({ errors }) => errors).sort(),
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
  /** The errors outside a test, such as a web server that did not start. */
  errors: readonly Readonly<{ message?: string }>[];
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

type Run =
  Report["suites"][number]["specs"][number]["tests"][number]["results"][number];

// Playwright gives every failed run the same status. A difference has one error and one -diff image. A stop, such as a
// timeout after a difference, adds an error without an image and leaves sizes unchecked. A story that never renders
// the same way twice has a -previous image.
const isComparison = ({ errors, attachments }: Run): boolean => {
  const count = (suffix: string): number =>
    attachments.filter(({ name }) => name.endsWith(suffix)).length;
  return errors.length === count(DIFF) && count(PREVIOUS) === 0;
};

/** The failed stories of a run. A story that could not be compared at every size has no shots. */
export const outcomesOf = (report: Report): readonly Outcome[] => {
  if (report.errors.length > 0)
    throw new Error(
      report.errors.map(({ message = "" }) => message).join("\n"),
    );
  return report.suites
    .flatMap(({ specs }) => specs)
    .filter(({ ok }) => !ok)
    .map(({ title, tests }) => {
      const results = tests.flatMap((run) => run.results);
      return {
        id: title.split(" ")[0] ?? title,
        shots: (results.every(isComparison) ? results : [])
          .flatMap(({ attachments }) => attachments)
          .filter(({ name }) => name.endsWith(ACTUAL))
          .map(({ name, path = "" }) => ({
            name: name.slice(0, -ACTUAL.length),
            actual: path,
          })),
      };
    });
};

// Takes a screenshot of each story into the folder of expected screenshots that has none, and returns the failed ones.
const screenshot = (
  ids: readonly string[],
  storybookStatic: string,
  expected: string,
  output: string,
): readonly Outcome[] => {
  if (ids.length === 0) return [];
  spawnSync(
    "pnpm",
    ["exec", "playwright", "test", "--project=visual", "stories.spec.ts"],
    {
      cwd: STORYBOOK_DIR,
      stdio: "inherit",
      env: {
        ...process.env,
        VISUAL_STORIES: JSON.stringify(ids),
        VISUAL_STATIC: storybookStatic,
        VISUAL_SNAPSHOTS: expected,
        VISUAL_OUTPUT: output,
      },
    },
  );
  return outcomesOf(
    JSON.parse(readFileSync(join(output, "report.json"), "utf8")),
  );
};

// Only on the head: the Storybook of the base has the base's Button, but the page loads the CSS of the head.
const plainHtmlProblems = (): readonly string[] =>
  spawnSync(
    "pnpm",
    ["exec", "playwright", "test", "--project=visual", "plain-html.spec.ts"],
    {
      cwd: STORYBOOK_DIR,
      stdio: "inherit",
    },
  ).status === 0
    ? []
    : ["a component on the plain HTML page looks different from its story"];

const run = (command: string, args: readonly string[], cwd: string): void => {
  execFileSync(command, args, { cwd, stdio: "inherit" });
};

const shotFiles = (id: string): readonly string[] =>
  shotsOf(id).map(({ name }) => join(BASE_DIR, `${name}.png`));

const hasBase = (id: string): boolean => shotFiles(id).every(existsSync);

const publishChanges = (
  failed: readonly Outcome[],
  expected: string,
  part: string,
): void => {
  const images = join(part, "ui-changes");
  const shots = failed.flatMap((outcome) => outcome.shots);
  mkdirSync(images, { recursive: true });
  shots.forEach(({ name, actual }) => {
    cpSync(join(expected, `${name}.png`), join(images, `${name}-before.png`));
    cpSync(actual, join(images, `${name}-after.png`));
  });
  writeFileSync(
    join(part, "ui-changes.json"),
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

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8"));

const compare = (base: string, shard: Shard): void => {
  const stories = readStories(STORYBOOK_DIR);
  const all = storiesToCheck(stories, affectedStoryFiles(base));
  const inShard = shardOf(stories, shard);
  const ids = all.filter((id) => inShard.includes(id));
  console.log(`checking ${all.length} of ${stories.length} stories`);
  console.log(`shard ${shard.index} of ${shard.total}: ${ids.length} stories`);
  const before = existsSync(BASE_DIR) ? readdirSync(BASE_DIR).length : 0;
  fillBase(base, ids);
  if (readdirSync(BASE_DIR).length !== before)
    appendOutput(
      "cache-key",
      cacheKeyOf(process.env["CACHE_PREFIX"] ?? "ui-base"),
    );
  const baseIds = readJson<readonly string[]>(BASE_STORIES);
  const expected = join(RESULTS, "expected");
  const part = join(PARTS, `${shard.index}`);
  [expected, PARTS].forEach((folder) =>
    rmSync(folder, { recursive: true, force: true }),
  );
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
    join(part, "head"),
  );
  publishChanges(failed, expected, part);
  const result = resultOf({
    base,
    head: stories.map(({ id }) => id),
    baseIds,
    checked: ids.length,
    failed,
    baseFailed,
  });
  writeFileSync(
    join(part, "result.json"),
    JSON.stringify({ ...result, shards: shard.total }),
  );
};

// The Board of the built Storybook shows the images of ui-changes/: src/board/StoryFrame.tsx.
const merge = (labeled: boolean): readonly string[] => {
  const parts = (existsSync(PARTS) ? readdirSync(PARTS) : []).map((name) =>
    join(PARTS, name),
  );
  const result = mergeResults(
    parts.map((part) => readJson<Part>(join(part, "result.json"))),
  );
  const storybookStatic = join(STORYBOOK_DIR, "storybook-static");
  const head = join(RESULTS, "head");
  rmSync(head, { recursive: true, force: true });
  // A shard without a story to compare has no head/, and an artifact leaves out an empty ui-changes/.
  const copy = (from: string, to: string): void => {
    if (existsSync(from)) cpSync(from, to, { recursive: true });
  };
  parts.forEach((part) => {
    copy(join(part, "head"), head);
    copy(join(part, "ui-changes"), join(storybookStatic, "ui-changes"));
  });
  writeFileSync(
    join(storybookStatic, "ui-changes.json"),
    JSON.stringify(
      parts.flatMap((part) =>
        readJson<readonly string[]>(join(part, "ui-changes.json")),
      ),
    ),
  );
  writeFileSync(join(RESULTS, "ui-result.json"), JSON.stringify(result));
  return [...problemsOf(result, labeled), ...plainHtmlProblems()];
};

if (import.meta.main) {
  const base = process.env["MERGE_BASE"] ?? "";
  const step = process.argv[2];
  if (step !== "merge" && base === "") {
    console.error("usage: MERGE_BASE=<commit> pnpm visual [compare | merge]");
    process.exit(2);
  }
  if (step !== "merge")
    compare(base, {
      index: Number(process.env["SHARD_INDEX"] ?? 1),
      total: Number(process.env["SHARD_TOTAL"] ?? 1),
    });
  if (step !== "compare") {
    const problems = merge(process.env["UI_CHANGE"] === "true");
    problems.forEach((problem) => console.error(problem));
    process.exitCode = problems.length === 0 ? 0 : 1;
  }
}
