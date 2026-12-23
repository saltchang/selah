import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { locales } from "@selah/i18n";
import type { SignInPage } from "../src/ui/signInPage";
import { signInPageId } from "../src/ui/signInPage";

/** A sign-in page and the URL path that the server sends it at. */
export interface PrerenderedPage {
  readonly page: SignInPage;
  readonly path: "/" | "/app-sign-in";
}

const onOff = [false, true];

const methods = onOff.flatMap((signInLink) =>
  onOff.map((passkey) => ({ signInLink, passkey })),
);

const pages: readonly SignInPage[] = locales.flatMap((locale) =>
  methods.flatMap((offered: Pick<SignInPage, "signInLink" | "passkey">) =>
    [[] as const, ["google"] as const].map((providers) => ({
      locale,
      ...offered,
      providers,
    })),
  ),
);

/** Every sign-in page the server may send: one for each path, each locale and each set of sign-in methods a deployment offers. */
export const signInPages: readonly PrerenderedPage[] = (
  ["/", "/app-sign-in"] as const
).flatMap((path) => pages.map((page) => ({ page, path })));

/** The path under `dist` that the API server reads a sign-in page from. */
export const fileOf = ({
  page: { locale, signInLink, passkey, providers },
  path,
}: PrerenderedPage): string =>
  `sign-in/${locale}${signInLink ? "-link" : ""}${passkey ? "-passkey" : ""}${providers.includes("google") ? "-google" : ""}${path === "/" ? "" : "-app"}.html`;

const hashOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

const unescapeAttribute = (value: string): string =>
  value
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

const inlineScript = /<script>(.*?)<\/script>/gsu;
const styleAttribute = / style="([^"]*)"/gu;

/** `#root` without inline code, which the CSP blocks, and that code, which the build serves as files instead. */
export interface Separated {
  readonly html: string;
  readonly scripts: readonly string[];
  readonly styles: readonly string[];
}

// React writes the script that replays a form sent before hydration, and React Aria writes style attributes.
export const separate = (root: string): Separated => ({
  html: root
    .replaceAll(inlineScript, "")
    .replaceAll(
      styleAttribute,
      (_match, style: string) =>
        ` data-prerender-style="${hashOf(unescapeAttribute(style))}"`,
    ),
  scripts: Array.from(
    root.matchAll(inlineScript),
    ([, script = ""]: readonly string[]) => script,
  ),
  styles: Array.from(
    root.matchAll(styleAttribute),
    ([, style = ""]: readonly string[]) => unescapeAttribute(style),
  ),
});

// An inline style wins over the classes of its element, so each declaration is important.
export const stylesheetOf = (styles: readonly string[]): string =>
  [...new Set(styles)]
    .map(
      (style) =>
        `[data-prerender-style="${hashOf(style)}"]{${style
          .split(";")
          .filter((declaration) => declaration.trim() !== "")
          .map((declaration) => `${declaration} !important`)
          .join(";")}}`,
    )
    .join("\n");

/** The files of a set of prerendered pages: the code that `separate` took out of them, under content-hashed names. */
export const assetsOf = (
  separated: readonly Separated[],
): Readonly<Record<string, string>> => {
  const script = [...new Set(separated.flatMap(({ scripts }) => scripts))].join(
    "\n",
  );
  const stylesheet = stylesheetOf(separated.flatMap(({ styles }) => styles));
  return {
    ...(script === ""
      ? {}
      : { [`assets/prerender-${hashOf(script)}.js`]: script }),
    ...(stylesheet === ""
      ? {}
      : { [`assets/prerender-${hashOf(stylesheet)}.css`]: stylesheet }),
  };
};

const tagOf = (path: string): string =>
  path.endsWith(".css")
    ? `<link rel="stylesheet" href="/${path}">`
    : `<script src="/${path}"></script>`;

// `<` in JSON cannot end the script element.
const jsonOf = (page: SignInPage): string =>
  JSON.stringify(page).replaceAll("<", "\\u003c");

/** `index.html` with the prerendered `#root`, its language, its sign-in methods and the files of its separated code. */
export const pageHtml = (
  template: string,
  page: SignInPage,
  root: string,
  assets: readonly string[],
): string => {
  const parts = [
    ['<html lang="zh-Hant-TW">', `<html lang="${page.locale}">`],
    [
      "</head>",
      // docs/architecture/architecture.md#預先渲染的登入頁 rule 3
      `${assets.map(tagOf).join("")}</head>`,
    ],
    [
      '<div id="root"></div>',
      `<div id="root">${root}</div><script type="application/json" id="${signInPageId}">${jsonOf(page)}</script>`,
    ],
  ] as const;
  return parts.reduce((html, [from, to]) => {
    if (!html.includes(from)) throw new Error(`index.html lacks ${from}`);
    return html.replace(from, to);
  }, template);
};

/** Writes every sign-in page and its assets into `dist`, from `#root` of each page. */
export const writeSignInPages = (
  dist: string,
  roots: readonly string[],
): void => {
  const separated = roots.map(separate);
  const assets = assetsOf(separated);
  for (const [path, content] of Object.entries(assets))
    writeFileSync(join(dist, path), content);
  const template = readFileSync(join(dist, "index.html"), "utf8");
  mkdirSync(join(dist, "sign-in"), { recursive: true });
  signInPages.forEach((prerendered, index) => {
    writeFileSync(
      join(dist, fileOf(prerendered)),
      pageHtml(
        template,
        prerendered.page,
        separated[index]?.html ?? "",
        Object.keys(assets),
      ),
    );
  });
};
