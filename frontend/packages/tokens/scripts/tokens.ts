import StyleDictionary from "style-dictionary";

const TOKENS = new URL("../tokens/", import.meta.url).pathname;

// Each context file overrides the default value of some semantic tokens, at the same token paths.
export const contexts = ["dark", "md", "xl", "reduced-motion"] as const;
export type Context = (typeof contexts)[number];

const sources = (context?: Context): readonly string[] => [
  `${TOKENS}base.json`,
  `${TOKENS}semantic.json`,
  ...(context === undefined ? [] : [`${TOKENS}${context}.json`]),
];

export type Token = Readonly<{ name: string; type: string; value: string }>;

// The fields this package reads from a Style Dictionary token.
type Resolved = Readonly<{
  name: string;
  filePath: string;
  path: readonly string[];
  $type?: unknown;
  $value?: unknown;
}>;

const isSemantic = (token: Resolved): boolean =>
  !token.filePath.endsWith("base.json");

const toToken = (token: Resolved): Token => ({
  name: token.name,
  type: String(token.$type),
  value: String(token.$value),
});

// Resolves the aliases and turns each semantic token's value into CSS, for the default values or one context.
export const semanticTokens = async (
  context?: Context,
): Promise<readonly Token[]> => {
  const dictionary = new StyleDictionary({
    source: [...sources(context)],
    // A context file overrides tokens on purpose, which Style Dictionary reports as collisions.
    log: { warnings: "disabled", verbosity: "silent" },
    platforms: { css: { transformGroup: "css" } },
  });
  const { allTokens } = await dictionary.getPlatformTokens("css");
  return allTokens.filter(isSemantic).map(toToken);
};

export const baseTokenNames = async (): Promise<readonly string[]> => {
  const dictionary = new StyleDictionary({
    source: [`${TOKENS}base.json`],
    log: { verbosity: "silent" },
    platforms: { css: { transformGroup: "css" } },
  });
  const { allTokens } = await dictionary.getPlatformTokens("css");
  return allTokens.map((token: Resolved) => token.path.slice(1).join("-"));
};

export type ContrastRule = Readonly<{
  foreground: string;
  min: number;
  backgrounds: readonly string[];
  overlays: readonly string[];
}>;

const colorName = (token: Resolved): string => token.path.slice(1).join("-");

// An alias such as {color.paper} names the color token paper.
const aliasName = (alias: unknown): string =>
  String(alias)
    .replace(/^\{color\.(.+)\}$/u, "$1")
    .replaceAll(".", "-");

const names = (aliases: unknown): readonly string[] =>
  Array.isArray(aliases) ? aliases.map(aliasName) : [];

// Style Dictionary resolves the aliases in $extensions too, so the rule is read from the original token.
const contrastRule = (
  token: Resolved & Readonly<{ original: object }>,
): readonly ContrastRule[] => {
  const extensions: Readonly<Record<string, unknown>> = Object(
    Reflect.get(token.original, "$extensions"),
  );
  const rule: Readonly<Record<string, unknown>> = Object(
    extensions["org.selah.contrast"],
  );
  if (typeof rule["min"] !== "number") return [];
  return [
    {
      foreground: colorName(token),
      min: rule["min"],
      backgrounds: names(rule["backgrounds"]),
      overlays: names(rule["overlays"]),
    },
  ];
};

const colors = async (context?: Context) => {
  const dictionary = new StyleDictionary({
    source: [...sources(context)],
    log: { warnings: "disabled", verbosity: "silent" },
    platforms: { css: { transformGroup: "css" } },
  });
  const { allTokens } = await dictionary.getPlatformTokens("css");
  return allTokens.filter(
    (token: Resolved) => isSemantic(token) && token.$type === "color",
  );
};

const values = (tokens: readonly Resolved[]): Record<string, string> =>
  Object.fromEntries(
    tokens.map((token) => [colorName(token), String(token.$value)]),
  );

// The semantic colors of each theme, and the contrast rules that semantic.json writes in $extensions.
export const colorTokens = async (): Promise<
  Readonly<{
    rules: readonly ContrastRule[];
    themes: Readonly<Record<"light" | "dark", Record<string, string>>>;
  }>
> => {
  const light = await colors();
  return {
    rules: light.flatMap(contrastRule),
    themes: { light: values(light), dark: values(await colors("dark")) },
  };
};
