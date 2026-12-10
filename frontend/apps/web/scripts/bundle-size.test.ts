import { expect, test } from "vitest";
import { firstPageScripts, summarize } from "./bundle-size";

test("finds the entry script and the preloaded modules of the first page", () => {
  const html = `<script type="module" crossorigin src="/assets/index-a1.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/react-b2.js">
    <link rel="stylesheet" crossorigin href="/assets/index-c3.css">`;

  expect(firstPageScripts(html)).toEqual([
    "/assets/index-a1.js",
    "/assets/react-b2.js",
  ]);
});

test("passes when the compressed scripts total at most 200 KB", () => {
  const result = summarize([
    { file: "/assets/index-a1.js", gzipBytes: 150_000 },
    { file: "/assets/react-b2.js", gzipBytes: 50_000 },
  ]);

  expect(result.withinBudget).toBe(true);
  expect(result.markdown).toContain("200.0 KB");
});

test("fails when the compressed scripts total more than 200 KB", () => {
  const result = summarize([
    { file: "/assets/index-a1.js", gzipBytes: 200_001 },
  ]);

  expect(result.withinBudget).toBe(false);
});
