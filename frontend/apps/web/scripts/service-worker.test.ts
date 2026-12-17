import { expect, test } from "vitest";
import { serviceWorker } from "./service-worker";

const cacheOf = (source: string) =>
  /selah-shell-[0-9a-f]{16}/.exec(source)?.[0];

test("precaches the built files of the app shell", () => {
  const source = serviceWorker(
    ["/assets/index-a1.js", "/index.html"],
    "<html>",
  );

  expect(source).toContain(
    'const shell = ["/assets/index-a1.js","/index.html"];',
  );
});

test("names the cache after the files, so a new release replaces the old shell", () => {
  const release = serviceWorker(
    ["/index.html", "/assets/index-a1.js"],
    "<html>",
  );

  expect(
    cacheOf(serviceWorker(["/assets/index-a1.js", "/index.html"], "<html>")),
  ).toBe(cacheOf(release));
  expect(
    cacheOf(serviceWorker(["/index.html", "/assets/index-b2.js"], "<html>")),
  ).not.toBe(cacheOf(release));
  expect(
    cacheOf(
      serviceWorker(["/index.html", "/assets/index-a1.js"], "<html lang>"),
    ),
  ).not.toBe(cacheOf(release));
});

test("answers a navigation without a connection with index.html, not the sign-in page at /", () => {
  expect(serviceWorker(["/index.html"], "<html>")).toContain(
    'caches.match("/index.html", { cacheName: cache })',
  );
});
