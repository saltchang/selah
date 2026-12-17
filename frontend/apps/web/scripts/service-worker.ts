import { createHash } from "node:crypto";

/**
 * The source of `sw.js`, the web client's service worker. It keeps only the app shell (docs/architecture/architecture.md#儲存的內容
 * rule 2): the API and score files always go to the network, and the offline storage holds the saved works.
 * `files` are the paths of the built files. Offline, a navigation gets `/index.html`, not `/`: the server sends the
 * prerendered sign-in page at `/` to a browser without a session, and a signed-in member keeps the client offline.
 * A release that changes a file changes the cache name, so the browser installs the new worker, which deletes the caches of older releases.
 */
export const serviceWorker = (
  files: readonly string[],
  indexHtml: string,
): string => {
  const version = createHash("sha256")
    .update([...files].sort().join("\n"))
    .update(indexHtml)
    .digest("hex")
    .slice(0, 16);
  return `const cache = "selah-shell-${version}";
const shell = ${JSON.stringify([...files].sort())};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(cache).then((open) => open.addAll(shell)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith("selah-shell-") && key !== cache).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/health/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/index.html", { cacheName: cache })));
    return;
  }
  if (!shell.includes(url.pathname)) return;
  event.respondWith(caches.match(request, { cacheName: cache }).then((hit) => hit ?? fetch(request)));
});
`;
};
