import { expect, test } from "vitest";
import { bundleSummary, lighthouseSummary, scriptUrls } from "./first-page";

const report = {
  categories: { performance: { score: 0.98 } },
  audits: {
    "largest-contentful-paint": { displayValue: "1.2 s" },
    "cumulative-layout-shift": { displayValue: "0" },
    "total-blocking-time": { displayValue: "30 ms" },
    "network-requests": {
      details: {
        items: [
          { url: "http://127.0.0.1:8080/", resourceType: "Document" },
          {
            url: "http://127.0.0.1:8080/assets/index-a1.js",
            resourceType: "Script",
          },
          {
            url: "http://127.0.0.1:8080/assets/home-b2.js",
            resourceType: "Script",
          },
          {
            url: "http://127.0.0.1:8080/assets/index-c3.css",
            resourceType: "Stylesheet",
          },
        ],
      },
    },
  },
};

test("takes every script the first page loads, including the ones loaded on demand", () => {
  expect(scriptUrls(report)).toEqual([
    "http://127.0.0.1:8080/assets/index-a1.js",
    "http://127.0.0.1:8080/assets/home-b2.js",
  ]);
});

test("lists each Core Web Vital of the representative run with its target", () => {
  const markdown = lighthouseSummary("http://127.0.0.1:8080/", report);

  expect(markdown).toContain("| 效能分數 | 98 | — |");
  expect(markdown).toContain("| LCP | 1.2 s | 最多 2.5 秒 |");
  expect(markdown).toContain("| CLS | 0 | 最多 0.1 |");
  expect(markdown).toContain("| TBT（代替 INP） | 30 ms | 最多 200 ms |");
});

test("passes when the compressed scripts total at most 200 KB", () => {
  const result = bundleSummary([
    { url: "/assets/index-a1.js", gzipBytes: 150_000 },
    { url: "/assets/home-b2.js", gzipBytes: 50_000 },
  ]);

  expect(result.withinBudget).toBe(true);
  expect(result.markdown).toContain("200.0 KB");
});

test("fails when the compressed scripts total more than 200 KB", () => {
  const result = bundleSummary([
    { url: "/assets/index-a1.js", gzipBytes: 200_001 },
  ]);

  expect(result.withinBudget).toBe(false);
  expect(result.markdown).toContain("超過上限");
});
