import { expect, test, type Page, type Route } from "@playwright/test";
import { expectAccessible } from "./a11y";
import {
  createScore,
  createVersion,
  showsPage,
  startButton,
  touch,
  type WithPage,
} from "./score";

const isFullScreen = (page: Page) =>
  page.evaluate(() => document.fullscreenElement !== null);

const start = async (page: Page, score: string) => {
  await page.goto(score);
  await startButton(page).click();
  await showsPage(page, 1);
};

const pressUntilFocused = async (page: Page, name: string) => {
  const button = page.getByRole("button", { name, exact: true });
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused({ timeout: 100 });
  }).toPass({ intervals: [0] });
};

test("runs service mode with the keyboard only, and returns to the page it left", async ({
  page,
}: WithPage) => {
  const score = await createScore(page, `E2E service keys ${Date.now()}`);
  await page.goto(score);
  await expect(startButton(page)).toBeVisible();
  await pressUntilFocused(page, "服事模式");
  await page.keyboard.press("Enter");
  await showsPage(page, 1);
  await expect(page).toHaveURL(
    `${score.replace("/score", "/service")}?type=staff&page=1`,
  );
  expect(await isFullScreen(page)).toBe(true);
  await expectAccessible(page);

  for (const [key, shown] of [
    ["ArrowRight", 2],
    ["PageDown", 3],
    ["ArrowLeft", 2],
    ["PageUp", 1],
    ["Space", 2],
  ] as const) {
    await page.keyboard.press(key);
    await showsPage(page, shown);
  }

  await pressUntilFocused(page, "深色主題");
  await page.keyboard.press("Space");
  await expect(
    page.locator('head > meta[name="color-scheme"]'),
  ).toHaveAttribute("content", "dark");
  await expectAccessible(page);
  await page.keyboard.press("Space");
  await showsPage(page, 2);

  await pressUntilFocused(page, "五線譜");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("menuitemradio", { name: "五線譜" }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await showsPage(page, 1, 1);
  expect(await isFullScreen(page)).toBe(true);

  await pressUntilFocused(page, "和弦譜");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await showsPage(page, 1);
  await page.keyboard.press("PageDown");
  await showsPage(page, 2);
  await page.keyboard.press("Escape");

  await expect(page).toHaveURL(`${score}?type=staff&page=2`);
  await expect(page.getByText("第 2 頁，共 3 頁").first()).toBeVisible();
  expect(await isFullScreen(page)).toBe(false);

  await startButton(page).click();
  await showsPage(page, 2);
  await page.keyboard.press("PageDown");
  await showsPage(page, 3);
  await pressUntilFocused(page, "離開服事模式");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${score}?type=staff&page=3`);
});

test("turns the pages with a tap on each side and a swipe each way", async ({
  page,
}: WithPage) => {
  await start(page, await createScore(page, `E2E service taps ${Date.now()}`));
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const y = height / 2;

  await page.mouse.click(width * 0.9, y);
  await showsPage(page, 2);
  await page.mouse.click(width * 0.1, y);
  await showsPage(page, 1);

  // Headless Chromium scrolls no full screen page by touch. A reload keeps service mode, in the window.
  await page.reload();
  await showsPage(page, 1);
  const session = await page.context().newCDPSession(page);
  const swipe = async (shares: readonly number[]) => {
    for (const [step, share] of shares.entries())
      await touch(session, step === 0 ? "touchStart" : "touchMove", [
        { x: width * share, y },
      ]);
    await touch(session, "touchEnd", []);
  };
  const left = [0.8, 0.7, 0.55, 0.4, 0.25, 0.1];
  await swipe(left);
  await showsPage(page, 2);
  await swipe(left.toReversed());
  await showsPage(page, 1);

  // A touch that shows the hidden controls must not land on them.
  const tapLowerEdge = async (share: number) => {
    await expect(page.locator(".selah-service-chrome")).toHaveAttribute(
      "data-idle",
      "true",
      { timeout: 15_000 },
    );
    await touch(session, "touchStart", [{ x: width * share, y: height - 30 }]);
    await touch(session, "touchEnd", []);
  };
  await tapLowerEdge(0.9);
  await showsPage(page, 2);
  await tapLowerEdge(0.1);
  await showsPage(page, 1);
});

test("keeps the screen on until the member leaves", async ({
  page,
}: WithPage) => {
  // Headless Chromium refuses the lock that a browser window grants on its own.
  await page.context().grantPermissions(["screen-wake-lock"]);
  await page.addInitScript(() => {
    const locks: WakeLockSentinel[] = [];
    const request = navigator.wakeLock.request.bind(navigator.wakeLock);
    navigator.wakeLock.request = async (type) => {
      const lock = await request(type);
      locks.push(lock);
      return lock;
    };
    Object.assign(window, { locks });
  });
  const held = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            readonly locks: readonly Readonly<{ released: boolean }>[];
          }
        ).locks.filter(({ released }) => !released).length,
    );
  const score = await createScore(page, `E2E service screen ${Date.now()}`);
  await page.goto(score);
  expect(await held()).toBe(0);
  await startButton(page).click();
  await expect.poll(held).toBe(1);

  await page.getByRole("button", { name: "離開服事模式" }).click();

  await expect(page).toHaveURL(/\/score\?/u);
  await expect.poll(held).toBe(0);
});

test("fills the window in a browser without the Fullscreen API", async ({
  page,
}: WithPage) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Element.prototype, "requestFullscreen");
  });
  await start(
    page,
    await createScore(page, `E2E service no full screen ${Date.now()}`),
  );
  expect(await isFullScreen(page)).toBe(false);
  await expect(page.getByRole("banner")).toHaveCount(0);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeInViewport();
  expect(
    await page.evaluate(() => [
      document.documentElement.scrollWidth <= innerWidth,
      document.documentElement.scrollHeight <= innerHeight,
    ]),
  ).toEqual([true, true]);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/score\?type=staff&page=1$/u);
});

test("saves the work to the device when service mode starts", async ({
  page,
}: WithPage) => {
  const title = `E2E service saves ${Date.now()}`;
  await start(page, await createScore(page, title));

  await expect(async () => {
    await page.goto("/");
    await expect(
      page
        .getByRole("region", { name: "已存到裝置" })
        .getByText(title, { exact: true }),
    ).toBeVisible({ timeout: 2000 });
  }).toPass();
});

test("starts service mode when the device cannot store the work, and says so", async ({
  page,
}: WithPage) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("The quota is exceeded.", "QuotaExceededError");
    };
  });
  const title = `E2E service not saved ${Date.now()}`;
  await start(page, await createScore(page, title));

  await expect(page.getByRole("alert")).toHaveText(
    `「${title}」無法離線使用。`,
  );
  await expectAccessible(page);
});

test("shows that service mode loads, why it failed, and that there is no score", async ({
  page,
}: WithPage) => {
  const { id } = await createVersion(page, `E2E service states ${Date.now()}`);
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const request = `**/api/v1/versions/${id}`;
  await page.route(request, async (route: Readonly<Route>) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await page.goto(`/versions/${id}/service`);

  await expect(page.getByText("正在載入版本…")).toBeVisible();
  answer();
  await expect(page.getByRole("alert")).toContainText("伺服器發生錯誤");
  await page.unroute(request);
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(page.getByText("還沒有樂譜檔。")).toBeVisible();
  await expectAccessible(page);
});

for (const width of [640, 768, 1200])
  test(`fits service mode in ${width} px`, async ({ page }: WithPage) => {
    await page.setViewportSize({ width, height: 900 });
    await start(page, await createScore(page, `E2E service width ${width}`));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`service-${width}.png`),
    });
  });
