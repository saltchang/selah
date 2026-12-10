import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

interface Report {
  readonly categories: { readonly performance: { readonly score: number } };
  readonly audits: Readonly<
    Record<string, { readonly displayValue?: string } | undefined>
  >;
}

interface ManifestEntry {
  readonly url: string;
  readonly isRepresentativeRun: boolean;
  readonly jsonPath: string;
}

const METRICS = [
  ["largest-contentful-paint", "LCP", "最多 2.5 秒"],
  ["cumulative-layout-shift", "CLS", "最多 0.1"],
  ["total-blocking-time", "TBT（代替 INP）", "最多 200 ms"],
] as const;

export const summarize = (url: string, report: Report): string =>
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

if (import.meta.main) {
  const reports = join(import.meta.dirname, "..", ".lighthouseci", "reports");
  const manifest = JSON.parse(
    readFileSync(join(reports, "manifest.json"), "utf8"),
  ) as readonly ManifestEntry[];
  const markdown = manifest
    .filter(({ isRepresentativeRun }) => isRepresentativeRun)
    .map(({ url, jsonPath }) =>
      summarize(url, JSON.parse(readFileSync(jsonPath, "utf8")) as Report),
    )
    .join("\n");
  console.log(markdown);
  const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
  if (summaryFile !== undefined) appendFileSync(summaryFile, markdown);
}
