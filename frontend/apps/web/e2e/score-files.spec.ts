import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";

// One page drawn by e2e/scores/make-score-pdf.py: a JBIG2 staff on top and a JPEG 2000 color gradient below.
const scorePdf = new URL("scores/jbig2-jpx.pdf", import.meta.url).pathname;

interface Painted {
  readonly black: number;
  readonly colored: number;
}

// The share of the JBIG2 image's pixels that are black, and of the JPEG 2000 image's pixels that are colored.
const paintedShares = (page: Page): Promise<Painted> =>
  page.getByRole("img", { name: "第 1 頁" }).evaluate((canvas: unknown) => {
    const { width, height } = canvas as HTMLCanvasElement;
    const pixels = (canvas as HTMLCanvasElement)
      .getContext("2d")!
      .getImageData(0, 0, width, height);
    // The page is 595 by 842 points; the images sit at these points, measured from the top left.
    const share = (
      [x0, y0, x1, y1]: readonly number[],
      test: (r: number, g: number, b: number) => boolean,
    ) => {
      const scale = width / 595;
      const [left, top, right, bottom] = [x0, y0, x1, y1].map((point) =>
        Math.round(point! * scale),
      ) as [number, number, number, number];
      let count = 0;
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) {
          const i = (y * width + x) * 4;
          if (test(pixels.data[i]!, pixels.data[i + 1]!, pixels.data[i + 2]!))
            count++;
        }
      return count / ((right - left) * (bottom - top));
    };
    return {
      black: share([50, 67, 550, 192], (r, g, b) => r < 64 && g < 64 && b < 64),
      colored: share([150, 292, 450, 492], (r, _g, b) => Math.abs(r - b) > 64),
    };
  });

test("uploads a PDF score file and shows its JBIG2 and JPEG 2000 images under the CSP", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const cspMessages: string[] = [];
  page.on("console", (message) => {
    if (/Content.Security.Policy|Refused to/i.test(message.text()))
      cspMessages.push(message.text());
  });
  const decoders: string[] = [];
  page.on("requestfinished", (request: Readonly<Pick<Request, "url">>) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/pdfjs/")) decoders.push(pathname);
  });
  const title = `E2E score ${Date.now()}`;
  await page.goto("/");
  await page
    .getByRole("form", { name: "新增作品" })
    .getByLabel("標題")
    .fill(title);
  await page.getByRole("button", { name: "新增", exact: true }).click();
  const created = page.getByRole("region", { name: "在這個頁面新增的作品" });
  await created.getByRole("button", { name: `「${title}」的樂譜` }).click();

  const form = created.getByRole("form", { name: "上傳 PDF 樂譜檔" });
  await form.getByLabel("譜種").selectOption({ label: "五線譜" });
  await form.getByLabel("PDF 檔").setInputFiles(scorePdf);
  await form.getByRole("button", { name: "上傳" }).click();
  await expect(form.getByRole("status")).toHaveText("已上傳五線譜。");
  await created.getByRole("button", { name: "閱讀五線譜" }).click();

  await expect(page.getByRole("img", { name: "第 1 頁" })).toBeVisible();
  const painted = await paintedShares(page);
  // The staff lines and note heads cover about 15% of the JBIG2 image; an inverted image covers 85%.
  expect(painted.black).toBeGreaterThan(0.08);
  expect(painted.black).toBeLessThan(0.24);
  expect(painted.colored).toBeGreaterThan(0.5);
  expect(decoders.sort()).toEqual([
    "/pdfjs/jbig2.wasm",
    "/pdfjs/openjpeg.wasm",
  ]);
  expect(cspMessages).toEqual([]);
  const violations = (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations;
  expect(violations).toEqual([]);
});

test("rejects a score file that is not a PDF", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E not a score ${Date.now()}`;
  await page.goto("/");
  await page
    .getByRole("form", { name: "新增作品" })
    .getByLabel("標題")
    .fill(title);
  await page.getByRole("button", { name: "新增", exact: true }).click();
  const created = page.getByRole("region", { name: "在這個頁面新增的作品" });
  await created.getByRole("button", { name: `「${title}」的樂譜` }).click();

  const form = created.getByRole("form", { name: "上傳 PDF 樂譜檔" });
  await form.getByLabel("PDF 檔").setInputFiles({
    name: "score.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  });
  await form.getByRole("button", { name: "上傳" }).click();

  await expect(form.getByRole("alert")).toHaveText(
    "請選擇不超過 50 MB 的 PDF 檔。",
  );
  await expect(created.getByText("還沒有樂譜檔。")).toBeVisible();
});
