// Checks that the design system uses design tokens only (docs/architecture/design-system.md, rule 5):
// - a Tailwind class in @selah/ui or @selah/ui-domain must compile from a semantic token, without an arbitrary value;
// - a CSS file must not set the custom property of a token, whose only source is @selah/tokens/tokens/*.json.
import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The fields of a parsed Tailwind class that the check reads.
type Parsed = Readonly<{
  kind: string;
  value?: unknown;
  variants: readonly object[];
}>;

export type DesignSystem = Readonly<{
  parse: (className: string) => readonly Parsed[];
  compiles: (className: string) => boolean;
}>;
export type Source = Readonly<{ file: string; content: string }>;

const CONFIG_DIR = new URL("../.storybook/", import.meta.url).pathname;
const ROOT = new URL("../../../../", import.meta.url).pathname;
const CLASS_SOURCES = [
  "frontend/packages/ui/src",
  "frontend/packages/ui-domain/src",
];

const readExport = (specifier: string): string =>
  readFileSync(new URL(import.meta.resolve(specifier)), "utf8");

// The stylesheet of the stories, so the check knows the same classes as the components' CSS.
export const loadDesignSystem = async (): Promise<DesignSystem> => {
  const tailwind = await __unstable__loadDesignSystem(
    readFileSync(join(CONFIG_DIR, "preview.css"), "utf8"),
    { base: CONFIG_DIR },
  );
  return {
    parse: (className) => tailwind.parseCandidate(className),
    compiles: (className) => tailwind.candidatesToCss([className])[0] !== null,
  };
};

const leafNames = (group: unknown, prefix: string): readonly string[] => {
  const entries = Object.entries(Object(group)).filter(
    ([key]: readonly [string, unknown]) => !key.startsWith("$"),
  );
  if (Object.hasOwn(Object(group), "$value")) return [prefix];
  return entries.flatMap(([key, child]: readonly [string, unknown]) =>
    leafNames(child, prefix === "" ? key : `${prefix}-${key}`),
  );
};

const BASE_TOKENS: ReadonlySet<string> = new Set(
  leafNames(
    Reflect.get(
      JSON.parse(readExport("@selah/tokens/tokens/base.json")),
      "palette",
    ),
    "",
  ),
);

// The custom property a CSS line sets, such as --color-ink in "  --color-ink: #000;".
const setProperty = (line: string): string | undefined =>
  /^\s*(--[\w-]+)\s*:/u.exec(line)?.[1];

const TOKEN_PROPERTIES: ReadonlySet<string> = new Set(
  readExport("@selah/tokens/tokens.css")
    .split("\n")
    .map(setProperty)
    .filter((property) => property !== undefined),
);

const lineOf = (content: string, position: number): number =>
  content.slice(0, position).split("\n").length;

// The value of a functional class, such as { kind: "named", value: "primary" } for bg-primary.
const valueOf = (candidate: Parsed): Readonly<Record<string, unknown>> =>
  Object(candidate.kind === "functional" ? candidate.value : null);

const isArbitrary = (candidate: Parsed): boolean =>
  candidate.kind === "arbitrary" ||
  (candidate.kind === "functional" && valueOf(candidate).kind === "arbitrary");

// Forced colors mode needs CSS system colors, such as [Highlight], which no token holds.
const inForcedColors = (candidate: Parsed): boolean =>
  candidate.variants.some(
    (variant) => Reflect.get(variant, "root") === "forced-colors",
  );

const namedValue = (candidate: Parsed): string =>
  valueOf(candidate).kind === "named" ? String(valueOf(candidate).value) : "";

const classProblem = (
  designSystem: DesignSystem,
  className: string,
): string | undefined => {
  const parsed = designSystem.parse(className);
  const [first] = parsed;
  // A word such as "from" or "text" parses as a utility root without a value; it is prose, not a class.
  if (
    first === undefined ||
    (first.kind === "functional" && first.value === null)
  )
    return undefined;
  if (
    parsed.some(
      (candidate) => isArbitrary(candidate) && !inForcedColors(candidate),
    )
  )
    return `${className} uses an arbitrary value; use a design token`;
  if (designSystem.compiles(className)) return undefined;
  const value = namedValue(first);
  return BASE_TOKENS.has(value)
    ? `${className} uses the base token ${value}; use a semantic token`
    : `${className} uses ${value}, which is not a design token`;
};

export const classProblems = (
  designSystem: DesignSystem,
  { file, content }: Source,
): readonly string[] =>
  new Scanner({})
    .getCandidatesWithPositions({ content, extension: "tsx" })
    .flatMap(
      ({
        candidate,
        position,
      }: Readonly<{ candidate: string; position: number }>) => {
        const problem = classProblem(designSystem, candidate);
        return problem === undefined
          ? []
          : [`${file}:${lineOf(content, position)}: ${problem}`];
      },
    );

export const cssProblems = ({ file, content }: Source): readonly string[] =>
  content.split("\n").flatMap((line, index) => {
    const property = setProperty(line);
    return property !== undefined && TOKEN_PROPERTIES.has(property)
      ? [
          `${file}:${index + 1}: ${property} is a design token; change it in @selah/tokens/tokens/*.json`,
        ]
      : [];
  });

const files = (...patterns: readonly string[]): readonly string[] =>
  execFileSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ...patterns,
    ],
    { cwd: ROOT, encoding: "utf8" },
  )
    .split("\n")
    .filter((file) => file !== "" && !file.includes("/dist/"));

const source = (file: string): Source => ({
  file,
  content: readFileSync(join(ROOT, file), "utf8"),
});

if (import.meta.main) {
  const designSystem = await loadDesignSystem();
  const problems = [
    ...files(...CLASS_SOURCES.flatMap((dir) => [`${dir}/*.ts`, `${dir}/*.tsx`]))
      .map(source)
      .flatMap((file) => classProblems(designSystem, file)),
    ...files("frontend/*.css").map(source).flatMap(cssProblems),
  ];
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length === 0 ? 0 : 1;
}
