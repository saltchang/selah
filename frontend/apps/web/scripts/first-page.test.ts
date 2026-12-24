import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  bundleSummary,
  lighthouseSummary,
  run,
  scriptUrls,
  type Report,
} from "./first-page";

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
          {
            url: "http://127.0.0.1:8080/api/v1/recent-versions",
            resourceType: "Fetch",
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

const created: string[] = [];

const reportsWith = (
  isRepresentativeRun: boolean,
  opened: Report = report,
): string => {
  const reports = mkdtempSync(join(tmpdir(), "first-page-"));
  created.push(reports);
  const jsonPath = join(reports, "report.json");
  writeFileSync(jsonPath, JSON.stringify(opened));
  writeFileSync(
    join(reports, "manifest.json"),
    JSON.stringify([
      { url: "http://127.0.0.1:8080/", isRepresentativeRun, jsonPath },
    ]),
  );
  return reports;
};

const serveScripts = (status: number, bytes: number): void => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(new Uint8Array(randomBytes(bytes)), {
          status,
        }),
      ),
    ),
  );
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("writes the summary of the representative run and passes within the budget", async () => {
  serveScripts(200, 1_000);
  const reports = reportsWith(true);
  const summaryFile = join(reports, "summary.md");

  expect(await run(reports, summaryFile)).toBe(0);
  expect(readFileSync(summaryFile, "utf8")).toContain("| LCP | 1.2 s |");
});

test("fails when the scripts the first page loads exceed the budget", async () => {
  serveScripts(200, 120_000);

  expect(await run(reportsWith(true), undefined)).toBe(1);
});

test("fails when Lighthouse marked no run as representative", async () => {
  expect(await run(reportsWith(false), undefined)).toBe(1);
});

test("stops when a script of the first page cannot be downloaded", async () => {
  serveScripts(404, 0);

  await expect(run(reportsWith(true), undefined)).rejects.toThrow("HTTP 404");
});

test("stops when Lighthouse measured the sign-in page instead of the home page", async () => {
  serveScripts(200, 1_000);
  const { items } = report.audits["network-requests"].details;
  const signInPage = {
    ...report,
    audits: {
      ...report.audits,
      "network-requests": {
        details: {
          items: items.filter(
            ({ url }: Readonly<{ url: string }>) =>
              !url.endsWith("/recent-versions"),
          ),
        },
      },
    },
  };

  await expect(run(reportsWith(true, signInPage), undefined)).rejects.toThrow(
    "did not open the home page",
  );
});
