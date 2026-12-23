import { readFileSync } from "node:fs";
import { expect, type Page, type Route, test } from "@playwright/test";
import { openStory } from "../scripts/story.ts";

type PackageRoute = Readonly<Pick<Route, "request" | "fulfill">>;
type Example = Readonly<{ story: string; theme: string; button: string }>;

const PACKAGES = new URL("../../../packages/", import.meta.url);
const ORIGIN = "http://plain.test";

const BUTTONS: Readonly<Record<string, string>> = {
  primary: `<button class="selah-button" data-variant="primary">儲存</button>`,
  secondary: `<button class="selah-button" data-variant="secondary">儲存</button>`,
  ghost: `<button class="selah-button" data-variant="ghost">取消</button>`,
  danger: `<button class="selah-button" data-variant="danger">刪除</button>`,
  chip: `<button class="selah-button" data-variant="chip">PDF</button>`,
};

const examples: readonly Example[] = [
  ...Object.entries(BUTTONS).flatMap(
    ([variant, button]: readonly [string, string]) => [
      { story: `button--${variant}`, theme: "light", button },
      { story: `button--${variant}-dark`, theme: "dark", button },
    ],
  ),
  {
    story: "button--disabled",
    theme: "light",
    button: `<button class="selah-button" data-variant="primary" data-disabled="true" disabled>儲存</button>`,
  },
];

// A page of a project without React and Tailwind: only the CSS of the design tokens and of the components.
const htmlOf = ({ theme, button }: Example): string => `<!doctype html>
<html lang="zh-Hant-TW">
  <head>
    <meta charset="utf-8">
    <meta name="color-scheme" content="${theme}">
    <link rel="stylesheet" href="/tokens/dist/tokens.css">
    <link rel="stylesheet" href="/styles/src/index.css">
    <style>body { background-color: var(--color-paper); }</style>
  </head>
  <body>${button}</body>
</html>`;

const servePackages = async (
  route: PackageRoute,
  html: string,
): Promise<void> => {
  const { pathname } = new URL(route.request().url());
  return pathname === "/"
    ? route.fulfill({ contentType: "text/html", body: html })
    : route.fulfill({
        contentType: pathname.endsWith(".css") ? "text/css" : "font/woff2",
        body: readFileSync(new URL(`.${pathname}`, PACKAGES)),
      });
};

examples.forEach((example) =>
  test(`plain HTML ${example.story}`, async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    await openStory(page, example.story);
    const story = await page.getByRole("button").screenshot();
    await page.route(`${ORIGIN}/**`, async (route: PackageRoute) =>
      servePackages(route, htmlOf(example)),
    );
    await page.goto(`${ORIGIN}/`);
    await page.evaluate(async () => document.fonts.ready);
    const plain = await page.getByRole("button").screenshot();
    expect(plain.equals(story)).toBe(true);
  }),
);
