import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const LIMIT_BYTES = 200_000;

const METRICS = [
  ["largest-contentful-paint", "LCP", "最多 2.5 秒"],
  ["cumulative-layout-shift", "CLS", "最多 0.1"],
  ["total-blocking-time", "TBT（代替 INP）", "最多 200 ms"],
] as const;

interface NetworkRequest {
  readonly url: string;
  readonly resourceType?: string;
}

interface Audit {
  readonly displayValue?: string;
  readonly details?: { readonly items?: readonly NetworkRequest[] };
}

export interface Report {
  readonly categories: { readonly performance: { readonly score: number } };
  readonly audits: Readonly<Record<string, Audit | undefined>>;
}

interface ManifestEntry {
  readonly url: string;
  readonly isRepresentativeRun: boolean;
  readonly jsonPath: string;
}

interface Summary {
  readonly withinBudget: boolean;
  readonly markdown: string;
}

interface ScriptSize {
  readonly url: string;
  readonly gzipBytes: number;
}

const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} KB`;

export const scriptUrls = (report: Report): readonly string[] =>
  (report.audits["network-requests"]?.details?.items ?? [])
    .filter(({ resourceType }) => resourceType === "Script")
    .map(({ url }) => url);

/** The sign-in page never reads the recent versions, so a report without them did not measure the home page. */
export const isHomePage = (report: Report): boolean =>
  (report.audits["network-requests"]?.details?.items ?? []).some(
    ({ url }) => new URL(url).pathname === "/api/v1/recent-versions",
  );

export const lighthouseSummary = (url: string, report: Report): string =>
  [
    `### Lighthouse：${url}`,
    "",
    "| 指標 | 結果 | 目標 |",
    "| --- | --- | --- |",
    `| 效能分數 | ${Math.round(report.categories.performance.score * 100)} | — |`,
    ...METRICS.map(
      ([id, name, target]) =>
        `| ${name} | ${report.audits[id]?.displayValue ?? "—"} | ${target} |`,
    ),
    "",
  ].join("\n");

export const bundleSummary = (sizes: readonly ScriptSize[]): Summary => {
  const total = sizes.reduce((sum, { gzipBytes }) => sum + gzipBytes, 0);
  const withinBudget = total <= LIMIT_BYTES;
  const markdown = [
    "### 第一頁的 JavaScript（gzip）",
    "",
    "| 檔案 | 大小 |",
    "| --- | --- |",
    ...sizes.map(
      ({ url, gzipBytes }) =>
        `| \`${new URL(url, "http://localhost").pathname}\` | ${kilobytes(gzipBytes)} |`,
    ),
    `| 合計 | ${kilobytes(total)}（上限 ${kilobytes(LIMIT_BYTES)}）${withinBudget ? "" : " ❌ 超過上限"} |`,
    "",
  ].join("\n");
  return { withinBudget, markdown };
};

const gzipSize = async (url: string): Promise<ScriptSize> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return {
    url,
    gzipBytes: gzipSync(new Uint8Array(await response.arrayBuffer())).length,
  };
};

export const run = async (
  reports: string,
  summaryFile: string | undefined,
): Promise<number> => {
  const manifest = JSON.parse(
    readFileSync(join(reports, "manifest.json"), "utf8"),
  ) as readonly ManifestEntry[];
  const results = await Promise.all(
    manifest
      .filter(({ isRepresentativeRun }) => isRepresentativeRun)
      .map(async ({ url, jsonPath }): Promise<Summary> => {
        const report = JSON.parse(readFileSync(jsonPath, "utf8")) as Report;
        if (!isHomePage(report))
          throw new Error(`${url}: Lighthouse did not open the home page`);
        const bundle = bundleSummary(
          await Promise.all(scriptUrls(report).map(gzipSize)),
        );
        return {
          withinBudget: bundle.withinBudget,
          markdown: `${lighthouseSummary(url, report)}\n${bundle.markdown}`,
        };
      }),
  );
  const markdown = results.map((result) => result.markdown).join("\n");
  console.log(markdown);
  if (summaryFile !== undefined) appendFileSync(summaryFile, markdown);
  return results.length > 0 && results.every((result) => result.withinBudget)
    ? 0
    : 1;
};

if (import.meta.main)
  process.exitCode = await run(
    join(import.meta.dirname, "..", ".lighthouseci", "reports"),
    process.env["GITHUB_STEP_SUMMARY"],
  );
