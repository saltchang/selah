import { expect, test } from "@playwright/test";
import { CSP, SECURITY_MD_CSP } from "../vite.config";

test.use({ serviceWorkers: "block" });

const variants = [
  { name: "the CSP of security.md", csp: SECURITY_MD_CSP },
  { name: "the CSP without upgrade-insecure-requests", csp: CSP },
  { name: "the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval'", csp: CSP.replace(" 'wasm-unsafe-eval'", "") },
];

for (const { name, csp } of variants) {
  test(`PDF.js renders JBIG2 and JPEG 2000 images under ${name}`, async ({ page, context, browserName }, info) => {
    // The preview server sends CSP. This replaces the header on every response, the worker script included.
    await context.route("**/*", async (route) => {
      if (route.request().url().startsWith("https:")) return route.continue();
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": csp } });
    });
    const decoders: string[] = [];
    const failed: string[] = [];
    context.on("request", (r) => r.url().includes("/pdfjs/") && decoders.push(r.url().split("/pdfjs/")[1]!));
    context.on("requestfailed", (r) => failed.push(`${r.url()} ${r.failure()?.errorText}`));
    const messages: string[] = [];
    page.on("console", (m) => messages.push(m.text()));

    await page.goto("/score.html");
    if (csp === SECURITY_MD_CSP && browserName === "webkit") {
      // WebKit loads the scripts over https, which the http preview server does not serve.
      await expect.poll(() => failed.length).toBeGreaterThan(0);
      console.log(`${browserName}, ${name}: failed: ${failed[0]}`);
      return;
    }
    await expect(page.locator("#result")).toContainText("rendered", { timeout: 20_000 });
    const result = (await page.locator("#result").textContent())!;
    console.log(`${browserName}, ${name}: ${result}`);
    console.log(`${browserName}, ${name}: decoders fetched: ${decoders.sort().join(", ")}`);
    for (const m of messages.filter((m) => /wasm|WebAssembly|Content Security|Refused/i.test(m)))
      console.log(`${browserName}, ${name}: [console] ${m.slice(0, 200)}`);
    await page.locator("#page").screenshot({ path: info.outputPath("page.png") });

    const [, black, colored] = result.match(/black pixels (\d+); JPEG 2000 colored pixels (\d+)/)!.map(Number);
    // The staff lines and note heads cover about 15% of the 62,500 pixels of the JBIG2 image; an inverted image covers 85%.
    expect(black).toBeGreaterThan(5000);
    expect(black).toBeLessThan(15000);
    expect(colored).toBeGreaterThan(30000);
  });
}
