import { expect, test } from "vitest";
import { serviceWorker } from "./service-worker";

const cacheOf = (source: string) =>
  /selah-shell-[0-9a-f]{16}/.exec(source)?.[0];

test("precaches the built files of the app shell", () => {
  const source = serviceWorker(["/assets/index-a1.js", "/"], "<html>");

  expect(source).toContain('const shell = ["/","/assets/index-a1.js"];');
});

test("names the cache after the files, so a new release replaces the old shell", () => {
  const release = serviceWorker(["/", "/assets/index-a1.js"], "<html>");

  expect(cacheOf(serviceWorker(["/assets/index-a1.js", "/"], "<html>"))).toBe(
    cacheOf(release),
  );
  expect(
    cacheOf(serviceWorker(["/", "/assets/index-b2.js"], "<html>")),
  ).not.toBe(cacheOf(release));
  expect(
    cacheOf(serviceWorker(["/", "/assets/index-a1.js"], "<html lang>")),
  ).not.toBe(cacheOf(release));
});
