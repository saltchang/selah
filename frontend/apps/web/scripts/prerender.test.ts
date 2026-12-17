// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { prerenderSignInPages } from "./prerender";

let dist = "";

afterEach(() => {
  rmSync(dist, { recursive: true, force: true });
});

test("each prerendered sign-in page shows the sign-in methods of its deployment in its locale", async () => {
  dist = mkdtempSync(join(tmpdir(), "prerender-"));
  mkdirSync(join(dist, "assets"));
  writeFileSync(
    join(dist, "index.html"),
    '<!doctype html><html lang="zh-Hant-TW"><head></head><body><div id="root"></div></body></html>',
  );
  await prerenderSignInPages(dist);
  const page = (name: string) =>
    readFileSync(join(dist, "sign-in", name), "utf8");
  expect(page("en-link.html")).toContain("Email me a sign-in link");
  expect(page("en.html")).not.toContain("Email me a sign-in link");
  expect(page("en-google.html")).toContain("Google");
  expect(page("zh-Hant-TW-link-google.html")).toContain(
    '<html lang="zh-Hant-TW">',
  );
  expect(page("en-google.html")).toContain('href="/api/v1/sign-in/google"');
  expect(page("en-google-app.html")).toContain("Google");
  expect(page("en-google-app.html")).not.toContain("/api/v1/sign-in/google");
}, 60_000);
