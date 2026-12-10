import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const LIMIT_BYTES = 200_000;

export interface ScriptSize {
  readonly file: string;
  readonly gzipBytes: number;
}

export const firstPageScripts = (html: string): readonly string[] =>
  html.match(/(?<=(?:src|href)=")[^"]+\.js(?=")/g) ?? [];

const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} KB`;

export const summarize = (sizes: readonly ScriptSize[]) => {
  const total = sizes.reduce((sum, { gzipBytes }) => sum + gzipBytes, 0);
  const withinBudget = total <= LIMIT_BYTES;
  const rows = sizes.map(
    ({ file, gzipBytes }) => `| \`${file}\` | ${kilobytes(gzipBytes)} |`,
  );
  const markdown = [
    "### 第一頁的 JavaScript（gzip）",
    "",
    "| 檔案 | 大小 |",
    "| --- | --- |",
    ...rows,
    `| 合計 | ${kilobytes(total)}（上限 ${kilobytes(LIMIT_BYTES)}）${withinBudget ? "" : " ❌ 超過上限"} |`,
    "",
  ].join("\n");
  return { withinBudget, markdown };
};

if (import.meta.main) {
  const dist = join(import.meta.dirname, "..", "dist");
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const { withinBudget, markdown } = summarize(
    firstPageScripts(html).map((file) => ({
      file,
      gzipBytes: gzipSync(readFileSync(join(dist, file))).length,
    })),
  );
  console.log(markdown);
  const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
  if (summaryFile !== undefined) appendFileSync(summaryFile, markdown);
  process.exitCode = withinBudget ? 0 : 1;
}
