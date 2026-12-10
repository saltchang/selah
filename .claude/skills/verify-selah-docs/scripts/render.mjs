// Renders Markdown files the way GitHub shows them: GitHub's Markdown API for the HTML,
// mermaid for the diagrams (GitHub renders them with mermaid in an iframe), then a full-page screenshot.
// Usage: node render.mjs <tools-dir> <evidence-dir> <file.md>...
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const [tools, outDir, ...files] = process.argv.slice(2);
const require = createRequire(join(resolve(tools), "package.json"));
const { chromium } = require("playwright");
const mermaidJs = require.resolve("mermaid/dist/mermaid.min.js");
const css = readFileSync(
  require.resolve("github-markdown-css/github-markdown-light.css"),
  "utf8",
);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
let failures = 0;
for (const file of files) {
  const body = execFileSync(
    "gh",
    [
      "api",
      "markdown",
      "-F",
      `text=@${file}`,
      "-f",
      "mode=gfm",
      "-f",
      "context=saltchang/selah",
    ],
    { maxBuffer: 1 << 26 },
  ).toString();
  const html = `<!doctype html><meta charset="utf-8"><style>${css} body{max-width:1012px;margin:24px auto}</style><article class="markdown-body">${body}</article>`;
  const name = file
    .replace(/^(\.\/)?docs\//, "")
    .replace(/\.md$/, "")
    .replaceAll("/", "-");
  writeFileSync(join(outDir, `${name}.html`), html);
  // The HTML is GitHub's rendering of this repo's own docs.
  // nosemgrep: javascript.playwright.security.audit.playwright-setcontent-injection.playwright-setcontent-injection
  await page.setContent(html);
  await page.addScriptTag({ path: mermaidJs });
  const result = await page.evaluate(async () => {
    window.mermaid.initialize({ startOnLoad: false });
    const sections = [
      ...document.querySelectorAll('section[data-type="mermaid"]'),
    ];
    const errors = [];
    for (const [i, section] of sections.entries()) {
      const code = section.querySelector(".js-render-enrichment-target").dataset
        .plain;
      try {
        const { svg } = await window.mermaid.render(`d${i}`, code);
        section.innerHTML = svg;
      } catch (e) {
        errors.push(`diagram ${i + 1}: ${e.message.split("\n")[0]}`);
      }
    }
    return {
      diagrams: sections.length,
      tables: document.querySelectorAll("table").length,
      errors,
    };
  });
  await page.screenshot({ path: join(outDir, `${name}.png`), fullPage: true });
  console.log(
    `${file}: ${result.diagrams} diagrams, ${result.tables} tables, ${result.errors.length} errors -> ${join(outDir, name + ".png")}`,
  );
  for (const e of result.errors) console.log(`  ERROR ${e}`);
  failures += result.errors.length;
}
await browser.close();
process.exit(failures ? 1 : 0);
