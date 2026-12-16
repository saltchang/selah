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
