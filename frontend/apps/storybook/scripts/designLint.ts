// Checks that the name of a story has no issue number (docs/architecture/conventions/code.md), and that the design
// system uses design tokens only (docs/architecture/design-system.md, rule 5):
// - the CSS of @selah/styles must take its colors, lengths and durations from design tokens;
// - a component of @selah/ui or @selah/ui-domain must use only the classes of @selah/styles;
// - a Tailwind class in a story or a client's ui layer must compile from a semantic token, without an arbitrary value;
// - a component in those folders must not set a style prop or have a CSS file;
// - a CSS file must not set a custom property of a token, or a new one in a namespace that the tokens own, because
//   their only source is @selah/tokens/tokens/*.json.
import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Match = readonly string[] & Readonly<{ 0: string; index: number }>;
type Parsed = Readonly<{
  kind: string;
  value?: unknown;
  modifier?: unknown;
  variants: readonly object[];
}>;

export type DesignSystem = Readonly<{
  parse: (className: string) => readonly Parsed[];
  compiles: (className: string) => boolean;
}>;
export type Source = Readonly<{ file: string; content: string }>;

const CONFIG_DIR = new URL("../.storybook/", import.meta.url).pathname;
const ROOT = new URL("../../../../", import.meta.url).pathname;
const COMPONENT_SOURCES = [
  "frontend/packages/ui/src",
  "frontend/packages/ui-domain/src",
];
const CLASS_SOURCES = [...COMPONENT_SOURCES, "frontend/apps/*/src/ui"];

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

// The custom properties a CSS line sets, such as --color-ink in ":root { --color-ink: #000; }".
const setProperties = (line: string): readonly string[] =>
  line.match(/--[\w-]+(?=\s*:)/gu) ?? [];

const TOKENS_CSS = readExport("@selah/tokens/tokens.css");

const TOKEN_PROPERTIES: ReadonlySet<string> = new Set(
  TOKENS_CSS.split("\n").flatMap(setProperties),
);

const BREAKPOINTS: readonly string[] = [
  ...TOKENS_CSS.matchAll(/--breakpoint-[\w-]+:\s*([^;]+);/gu),
].map(([, value]: Match) => String(value));

// The Tailwind namespaces that the design tokens own, such as color in "--color-*: initial;".
const TOKEN_NAMESPACES: readonly string[] =
  readExport("@selah/tokens/tailwind.css").match(
    /--[\w-]+-(?=\*:\s*initial)/gu,
  ) ?? [];

const isToken = (property: string): boolean =>
  TOKEN_PROPERTIES.has(property) ||
  TOKEN_NAMESPACES.some((namespace) => property.startsWith(namespace));

const lineOf = (content: string, position: number): number =>
  content.slice(0, position).split("\n").length;

// The value of a functional class, such as { kind: "named", value: "primary" } for bg-primary.
const valueOf = (candidate: Parsed): Readonly<Record<string, unknown>> =>
  Object(candidate.kind === "functional" ? candidate.value : null);

const isArbitrary = (candidate: Parsed): boolean =>
  candidate.kind === "arbitrary" ||
  Reflect.get(Object(candidate.modifier), "kind") === "arbitrary" ||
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
  content.split("\n").flatMap((line, index) =>
    setProperties(line)
      .filter(isToken)
      .map(
        (property) =>
          `${file}:${index + 1}: ${property} sets a design token; change @selah/tokens/tokens/*.json`,
      ),
  );

export const styleProblems = ({ file, content }: Source): readonly string[] =>
  content
    .split("\n")
    .flatMap((line, index) =>
      /\bstyle\s*=\s*\{/u.test(line)
        ? [
            `${file}:${index + 1}: a style prop sets values outside the design tokens; use the classes of design tokens`,
          ]
        : [],
    );

export const componentCssProblems = ({ file }: Source): readonly string[] => [
  `${file}: a component takes its styles from @selah/styles, not from a CSS file of its own`,
];

type Declaration = Readonly<{
  property: string;
  value: string;
  position: number;
  inForcedColors: boolean;
}>;
type Rules = Readonly<{
  preludes: readonly Readonly<{ text: string; position: number }>[];
  open: readonly string[];
  declarations: readonly Declaration[];
}>;

const withoutComments = (css: string): string =>
  css.replaceAll(/\/\*[\s\S]*?\*\//gu, (comment) =>
    comment.replaceAll(/[^\n]/gu, " "),
  );

const declarationIn = (
  text: string,
  position: number,
  open: readonly string[],
): readonly Declaration[] => {
  const [, property, value] = /^([\w-]+)\s*:\s*([\s\S]+)$/u.exec(text) ?? [];
  return property === undefined || value === undefined
    ? []
    : [
        {
          property,
          value,
          position,
          inForcedColors: open.some((prelude) =>
            /^@media \(forced-colors: active\)$/u.test(prelude),
          ),
        },
      ];
};

// Splits CSS at its braces and semicolons: text before "{" opens a rule, and any other text is a declaration.
const rulesOf = (css: string): Rules =>
  [...withoutComments(css).matchAll(/([^{};]*)([{};])/gu)].reduce<Rules>(
    ({ preludes, open, declarations }, match: Match) => {
      const [, raw = "", end] = match;
      const text = raw.trim();
      const position = match.index + raw.length - raw.trimStart().length;
      if (end === "{")
        return {
          preludes: [...preludes, { text, position }],
          open: [...open, text],
          declarations,
        };
      return {
        preludes,
        open: end === "}" ? open.slice(0, -1) : open,
        declarations: [...declarations, ...declarationIn(text, position, open)],
      };
    },
    { preludes: [], open: [], declarations: [] },
  );

const COLOR_LITERAL =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/iu;
const COLOR_PROPERTY =
  /color$|^(?:--|background|border|outline|column-rule|text-decoration|text-emphasis|(?:box|text)-shadow|(?:backdrop-)?filter|fill|stroke)/u;
// The words that a property which can hold a color may use. A color name such as red is not one of them.
const NEUTRAL_WORDS: ReadonlySet<string> = new Set(
  "transparent currentcolor inherit none solid dashed underline separate to bottom in oklab".split(
    " ",
  ),
);
const NUMBER_WITH_UNIT = /(?<![\w.#-])[+-]?(?:\d*\.)?\d+([a-z]+)\b/giu;
// Relative to the container, the viewport or a turn, so no token holds them.
const RELATIVE_UNIT = /^(?:fr|deg|[sld]?v(?:[hwib]|min|max))$/u;

const colorNames = (declaration: Declaration): readonly string[] =>
  declaration.inForcedColors || !COLOR_PROPERTY.test(declaration.property)
    ? []
    : (declaration.value
        .replaceAll(/--[\w-]+/gu, "")
        .match(/(?<![\w.-])[a-z][\w-]*(?![\w(-])/giu)
        ?.filter((word) => !NEUTRAL_WORDS.has(word.toLowerCase())) ?? []);

const unknownTokens = ({ value }: Declaration): readonly string[] =>
  [...value.matchAll(/var\(\s*(--[\w-]+)/gu)]
    .map(([, name = ""]: Match) => name)
    .filter((name) => !TOKEN_PROPERTIES.has(name));

const fixedLengths = ({ property, value }: Declaration): readonly string[] =>
  [...value.matchAll(NUMBER_WITH_UNIT)]
    .filter(
      ([, unit = ""]: Match) =>
        !RELATIVE_UNIT.test(unit) &&
        !(unit === "em" && property === "letter-spacing"),
    )
    .map(([length]: Match) => length);

// CSS cannot read a custom property in a media query, so its width repeats the value of a breakpoint token.
const mediaProblems = (prelude: string): readonly string[] =>
  prelude.startsWith("@")
    ? [...prelude.matchAll(NUMBER_WITH_UNIT)]
        .map(([length]: Match) => length)
        .filter((length) => !BREAKPOINTS.includes(length))
        .map((length) => `${length} is not the value of a breakpoint token`)
    : [];

const declarationProblems = (declaration: Declaration): readonly string[] => {
  const literal = COLOR_LITERAL.exec(declaration.value);
  const values = [
    ...(literal === null ? colorNames(declaration) : [literal[0]]),
    ...fixedLengths(declaration),
    ...unknownTokens(declaration),
  ];
  return values.map(
    (value) =>
      `${declaration.property} uses ${value}, which is not a design token`,
  );
};

export const styleSheetProblems = ({
  file,
  content,
}: Source): readonly string[] => {
  const { preludes, declarations } = rulesOf(content);
  const at = (position: number, problem: string): string =>
    `${file}:${lineOf(content, position)}: ${problem}`;
  return [
    ...preludes.flatMap(({ text, position }) =>
      mediaProblems(text).map((problem) => at(position, problem)),
    ),
    ...declarations.flatMap((declaration) =>
      declarationProblems(declaration).map((problem) =>
        at(declaration.position, problem),
      ),
    ),
  ];
};

// The values that a className can take: "a" and "b" in {x === "y" ? "a" : "b"}.
const classValues = (expression: string): readonly string[] =>
  expression
    .replaceAll(/^\{|\}$/gu, "")
    .split(":")
    .map((branch) => (branch.split(/(?<!\?)\?(?!\?)/u).at(-1) ?? "").trim());

const classValueProblems = (value: string): readonly string[] => {
  const [, , classes] = /^(["'`])([^"'`$]*)\1$/u.exec(value) ?? [];
  return classes === undefined
    ? [
        `className takes ${value}; write the class of @selah/styles in className`,
      ]
    : classes
        .split(/\s+/u)
        .filter((name) => name !== "" && !name.startsWith("selah-"))
        .map((name) => `${name} is not a class of @selah/styles`);
};

export const componentClassProblems = ({
  file,
  content,
}: Source): readonly string[] =>
  [...content.matchAll(/className=("[^"]*"|\{[^}]*\})/gu)].flatMap(
    ({ 1: expression = "", index }: Match) =>
      classValues(expression)
        .flatMap(classValueProblems)
        .map((problem) => `${file}:${lineOf(content, index)}: ${problem}`),
  );

const STORY_NAME =
  /^export const (\w+)|\bas (\w+)|(?:\b(?:id|name|title):|\.storyName =)\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/gmu;
// "#" after a note name is a sharp, as in the chord C#7.
const ISSUE_NUMBER = /issue[\s_#-]*\d|(?<!\b[A-G])#\d/iu;

export const storyNameProblems = ({
  file,
  content,
}: Source): readonly string[] =>
  [...content.matchAll(STORY_NAME)].flatMap((match: Match) => {
    const name = match.slice(1).find((group) => group !== undefined) ?? "";
    return ISSUE_NUMBER.test(name)
      ? [
          `${file}:${lineOf(content, match.index)}: ${name} has an issue number; name the look of the story, and write the issue number in a comment`,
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
      .flatMap((file) => [
        ...classProblems(designSystem, file),
        ...styleProblems(file),
      ]),
    ...files(...CLASS_SOURCES.map((dir) => `${dir}/*.css`))
      .map(source)
      .flatMap(componentCssProblems),
    ...files(...COMPONENT_SOURCES.map((dir) => `${dir}/*.tsx`))
      .filter((file) => !file.endsWith(".stories.tsx"))
      .map(source)
      .flatMap(componentClassProblems),
    ...files("frontend/packages/styles/src/*.css")
      .map(source)
      .flatMap(styleSheetProblems),
    ...files("frontend/*.css").map(source).flatMap(cssProblems),
    ...files("frontend/*.stories.tsx").map(source).flatMap(storyNameProblems),
  ];
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length === 0 ? 0 : 1;
}
