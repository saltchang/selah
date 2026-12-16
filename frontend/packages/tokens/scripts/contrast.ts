import { type ContrastRule, colorTokens } from "./tokens.ts";

export type { ContrastRule };

type Colors = Readonly<Record<string, string>>;
type Rgba = readonly [number, number, number, number];

const HEX = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu;
const RGBA =
  /^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/iu;

const parse = (color: string): Rgba => {
  const hex = HEX.exec(color);
  if (hex !== null)
    return [
      Number.parseInt(hex[1] ?? "", 16),
      Number.parseInt(hex[2] ?? "", 16),
      Number.parseInt(hex[3] ?? "", 16),
      1,
    ];
  const rgba = RGBA.exec(color);
  if (rgba === null) throw new Error(`${color} is not a hex or rgba() color`);
  return [
    Number(rgba[1]),
    Number(rgba[2]),
    Number(rgba[3]),
    Number(rgba[4] ?? 1),
  ];
};

// Composites each layer over the one after it, so the last layer must be opaque.
const composite = (layers: readonly string[]): Rgba =>
  layers
    .map(parse)
    .reduceRight((below, [r, g, b, a]) => [
      r * a + below[0] * (1 - a),
      g * a + below[1] * (1 - a),
      b * a + below[2] * (1 - a),
      1,
    ]);

// WCAG 2.2 relative luminance: https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
const luminance = ([r, g, b]: Rgba): number => {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (lr ?? 0) + 0.7152 * (lg ?? 0) + 0.0722 * (lb ?? 0);
};

export const contrastRatio = (
  foreground: string,
  ...background: readonly string[]
): number => {
  const [lighter, darker] = [
    luminance(parse(foreground)),
    luminance(composite(background)),
  ].toSorted((a, b) => b - a);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
};

type Pair = Readonly<{
  rule: ContrastRule;
  background: string;
  overlay?: string;
}>;

const pairs = (rules: readonly ContrastRule[]): readonly Pair[] =>
  rules.flatMap((rule) =>
    rule.backgrounds.flatMap((background) => [
      { rule, background },
      ...rule.overlays.map((overlay) => ({ rule, background, overlay })),
    ]),
  );

const describePair = (
  theme: string,
  { rule, background, overlay }: Pair,
): string =>
  `${rule.foreground} on ${background}${overlay === undefined ? "" : ` with ${overlay}`} (${theme} theme)`;

const pairFailure = (
  theme: string,
  colors: Colors,
  pair: Pair,
): string | undefined => {
  const names = [pair.rule.foreground, pair.overlay, pair.background].filter(
    (name) => name !== undefined,
  );
  const missing = names.find((name) => colors[name] === undefined);
  if (missing !== undefined)
    return `${describePair(theme, pair)}: ${missing} has no color value`;
  const [foreground = "", ...background] = names.map(
    (name) => colors[name] ?? "",
  );
  const ratio = contrastRatio(foreground, ...background);
  if (ratio >= pair.rule.min) return undefined;
  return `${describePair(theme, pair)}: ${ratio.toFixed(2)}:1, needs at least ${pair.rule.min}:1`;
};

export const themeContrastFailures = (
  theme: string,
  colors: Colors,
  rules: readonly ContrastRule[],
): readonly string[] =>
  pairs(rules)
    .map((pair) => pairFailure(theme, colors, pair))
    .filter((failure) => failure !== undefined);

// Checks every pair that the foreground tokens' org.selah.contrast extension names, in each theme.
// The overrides replace resolved colors, so a test can try a value without editing tokens/*.json.
export const contrastFailures = async (
  overrides: Readonly<Record<string, Colors>> = {},
): Promise<readonly string[]> => {
  const { rules, themes } = await colorTokens();
  return Object.entries(themes).flatMap(
    ([theme, colors]: readonly [string, Colors]) =>
      themeContrastFailures(theme, { ...colors, ...overrides[theme] }, rules),
  );
};

if (import.meta.main) {
  const failures = await contrastFailures();
  failures.forEach((failure) => console.error(failure));
  process.exitCode = failures.length === 0 ? 0 : 1;
}
