import type { Token } from "./tokens.ts";

export type { Token };

const COLOR = /\s(#[\da-f]+|rgba?\([^)]*\))$/iu;

// A dark value becomes the second argument of light-dark(), so it follows the color-scheme of each element.
// Only colors can be the arguments, so a shadow may differ between the themes only in its color.
export const themed = (light: Token, dark: Token): string => {
  if (light.value === dark.value) return light.value;
  if (light.type === "color")
    return `light-dark(${light.value}, ${dark.value})`;
  const lightColor = COLOR.exec(light.value);
  const darkColor = COLOR.exec(dark.value);
  const geometry = light.value.slice(0, lightColor?.index);
  if (
    light.type !== "shadow" ||
    lightColor === null ||
    darkColor === null ||
    geometry !== dark.value.slice(0, darkColor.index)
  )
    throw new Error(
      `${light.name}: the dark theme may change only the color of a color or shadow token`,
    );
  return `${geometry} light-dark(${lightColor[1]}, ${darkColor[1]})`;
};

const declarations = (tokens: readonly Token[], indent: string): string =>
  tokens.map((token) => `${indent}--${token.name}: ${token.value};`).join("\n");

const changed = (
  defaults: readonly Token[],
  context: readonly Token[],
): readonly Token[] =>
  context.filter(
    (token) =>
      defaults.find((original) => original.name === token.name)?.value !==
      token.value,
  );

export type Override = Readonly<{
  condition: string;
  tokens: readonly Token[];
}>;

// The custom properties for any CSS. The meta element color-scheme overrides the system theme.
export const tokensCss = (
  light: readonly Token[],
  dark: readonly Token[],
  overrides: readonly Override[],
): string => {
  const values = light.map((token) => {
    const darkToken = dark.find((other) => other.name === token.name);
    return darkToken === undefined
      ? token
      : { ...token, value: themed(token, darkToken) };
  });
  const media = overrides
    .map(({ condition, tokens }): Override => ({
      condition,
      tokens: changed(light, tokens),
    }))
    .filter(({ tokens }) => tokens.length > 0)
    .map(
      ({ condition, tokens }) =>
        `\n@media ${condition} {\n  :root {\n${declarations(tokens, "    ")}\n  }\n}\n`,
    );
  return [
    `@import "./fonts.css";\n`,
    `:root {\n  color-scheme: light dark;\n${declarations(values, "  ")}\n}\n`,
    ...["light", "dark"].map(
      (scheme) =>
        `\n:root:has(> head > meta[name="color-scheme"][content="${scheme}"]) {\n  color-scheme: ${scheme};\n}\n`,
    ),
    ...media,
  ].join("");
};

// Tailwind's preflight and transition utilities read these.
const DEFAULTS: readonly Token[] = (
  [
    ["default-font-family", "var(--font-sans)"],
    ["default-mono-font-family", "var(--font-mono)"],
    ["default-transition-duration", "var(--duration-fast)"],
    ["default-transition-timing-function", "var(--ease-out)"],
  ] as const
).map(([name, value]) => ({ name, type: "", value }));

// The Tailwind namespaces that design tokens own. Their default values are removed, so a class such as bg-blue-600
// does not exist. Utilities read the custom properties of tokens.css; only the breakpoints need their values here.
const OWNED = [
  "color",
  "font",
  "text",
  "radius",
  "shadow",
  "inset-shadow",
  "drop-shadow",
  "text-shadow",
  "breakpoint",
  "ease",
  "animate",
];
export const tailwindCss = (tokens: readonly Token[]): string => {
  const breakpoints = tokens.filter((token) =>
    token.name.startsWith("breakpoint-"),
  );
  // Tailwind's duration classes read the transition-duration namespace, so duration-base reads --duration-base.
  const durations = tokens
    .filter((token) => token.name.startsWith("duration-"))
    .map((token) => ({
      ...token,
      name: `transition-${token.name}`,
      value: `var(--${token.name})`,
    }));
  const references = [
    ...tokens.filter((token) => !breakpoints.includes(token)),
    ...durations,
  ];
  return [
    `@import "./tokens.css";\n`,
    `\n@theme {\n${OWNED.map((space) => `  --${space}-*: initial;`).join("\n")}\n${declarations([...breakpoints, ...DEFAULTS], "  ")}\n}\n`,
    `\n@theme reference {\n${declarations(references, "  ")}\n}\n`,
  ].join("");
};
