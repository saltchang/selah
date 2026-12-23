import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  assetsOf,
  fileOf,
  pageHtml,
  separate,
  signInPages,
  stylesheetOf,
  writeSignInPages,
} from "./sign-in-pages";

const template =
  '<!doctype html><html lang="zh-Hant-TW"><head><title>selah</title></head><body><div id="root"></div></body></html>';

let dist = "";

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "sign-in-pages-"));
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "index.html"), template);
});

afterEach(() => {
  rmSync(dist, { recursive: true, force: true });
});

test("each path, locale and set of sign-in methods has its own file", () => {
  const files = signInPages.map(fileOf);
  expect(files).toHaveLength(32);
  expect(new Set(files).size).toBe(32);
  expect(files).toContain("sign-in/zh-Hant-TW.html");
  expect(files).toContain("sign-in/en-link-google.html");
  expect(files).toContain("sign-in/en-link-passkey-google.html");
  expect(files).toContain("sign-in/en-link-google-app.html");
});

test("separate takes inline scripts and style attributes out of the page", () => {
  const separated = separate(
    '<form><input style="color:red;width:&quot;1px&quot;"></form><script>replay()</script>',
  );
  expect(separated.html).not.toContain("<script>");
  expect(separated.html).not.toContain(" style=");
  expect(separated.html).toMatch(/data-prerender-style="[0-9a-f]{12}"/u);
  expect(separated.scripts).toEqual(["replay()"]);
  expect(separated.styles).toEqual(['color:red;width:"1px"']);
});

test("the stylesheet makes each declaration of a style attribute important, once", () => {
  const stylesheet = stylesheetOf(["color:red;", "color:red;"]);
  expect(stylesheet.split("\n")).toHaveLength(1);
  expect(stylesheet).toMatch(
    /^\[data-prerender-style="[0-9a-f]{12}"\]\{color:red !important\}$/u,
  );
});

test("pages without inline code have no assets", () => {
  expect(assetsOf([separate("<p>sign in</p>")])).toEqual({});
});

test("the page carries its locale, its sign-in methods and its assets", () => {
  const html = pageHtml(
    template,
    { locale: "en", signInLink: true, passkey: true, providers: ["google"] },
    "<p>Sign in</p>",
    ["assets/prerender-a.css", "assets/prerender-b.js"],
  );
  expect(html).toContain('<html lang="en">');
  expect(html).toContain(
    '<link rel="stylesheet" href="/assets/prerender-a.css"><script src="/assets/prerender-b.js"></script></head>',
  );
  expect(html).toContain(
    '<div id="root"><p>Sign in</p></div><script type="application/json" id="sign-in-page">{"locale":"en","signInLink":true,"passkey":true,"providers":["google"]}</script>',
  );
});

test("a template without #root is an error", () => {
  expect(() =>
    pageHtml(
      '<html lang="zh-Hant-TW"></head>',
      { locale: "en", signInLink: false, passkey: false, providers: [] },
      "",
      [],
    ),
  ).toThrow('index.html lacks <div id="root"></div>');
});

test("writeSignInPages writes every page and the assets they share", () => {
  writeSignInPages(
    dist,
    signInPages.map(
      ({ page: { locale } }) =>
        `<p style="margin:0">${locale}</p><script>replay()</script>`,
    ),
  );
  expect(readdirSync(join(dist, "sign-in"))).toHaveLength(32);
  const assets = readdirSync(join(dist, "assets"));
  expect(assets.filter((name) => name.endsWith(".js"))).toHaveLength(1);
  expect(assets.filter((name) => name.endsWith(".css"))).toHaveLength(1);
  const page = readFileSync(join(dist, "sign-in", "en.html"), "utf8");
  expect(page).toContain("<p data-prerender-style=");
  expect(page).not.toContain("<script>replay()</script>");
});
