import { expect, test } from "vitest";
import { summarize } from "./lighthouse-summary";

test("lists each Core Web Vital of the representative run with its target", () => {
  const markdown = summarize("http://127.0.0.1:8080/", {
    categories: { performance: { score: 0.98 } },
    audits: {
      "largest-contentful-paint": { displayValue: "1.2 s" },
      "cumulative-layout-shift": { displayValue: "0" },
      "total-blocking-time": { displayValue: "30 ms" },
    },
  });

  expect(markdown).toContain("| 效能分數 | 98 | — |");
  expect(markdown).toContain("| LCP | 1.2 s | 最多 2.5 秒 |");
  expect(markdown).toContain("| CLS | 0 | 最多 0.1 |");
  expect(markdown).toContain("| TBT（代替 INP） | 30 ms | 最多 200 ms |");
});
