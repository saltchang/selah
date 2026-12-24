import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import { appSignInRequest } from "./app";
import { createWorkWithScore } from "./fields";
import { invitationPath } from "./membership";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

const widths = [360, 768, 1200] as const;
const schemes = ["light", "dark"] as const;

type Screen = Readonly<{
  name: string;
  visitor: boolean;
  open: (page: Page) => Promise<void>;
}>;

const heading = (page: Page, name: string) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

const firstWorkLink = async (page: Page) => {
  await page.goto("/search");
  return page.getByRole("link", { name: "Music work 0001" });
};

const screens: readonly Screen[] = [
  {
    name: "sign-in",
    visitor: true,
    open: async (page) => {
      await page.goto("/");
      await heading(page, "登入");
    },
  },
  {
    name: "sign-in-link",
    visitor: true,
    open: async (page) => {
      await page.goto("/sign-in-link#token=appearance");
      await expect(page.getByRole("button")).not.toHaveCount(0);
    },
  },
  {
    name: "sign-in-failed",
    visitor: true,
    open: async (page) => {
      await page.goto("/sign-in-failed");
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  {
    name: "set-password",
    visitor: true,
    open: async (page) => {
      await page.goto("/setup-password#token=appearance");
      await expect(page.getByLabel("新密碼")).toBeVisible();
    },
  },
  {
    name: "accept-invitation",
    visitor: false,
    open: async (page) => {
      const email = `e2e-appearance-${test.info().testId}@selah.test`;
      await page.goto(await invitationPath(page, email));
      await expect(page.getByLabel("姓名")).toBeVisible();
    },
  },
  {
    name: "members",
    visitor: false,
    open: async (page) => {
      await invitationPath(
        page,
        `e2e-appearance-${test.info().testId}@selah.test`,
      );
      await page.goto("/admin/members");
      await expect(page.getByRole("grid")).toHaveCount(2);
    },
  },
  {
    name: "app-sign-in",
    visitor: false,
    open: async (page) => {
      await page.goto(appSignInRequest("appearance").page);
      await expect(
        page.getByRole("button", { name: "允許 App 登入" }),
      ).toBeVisible();
    },
  },
  {
    name: "home",
    visitor: false,
    open: async (page) => {
      const work = await firstWorkLink(page);
      const [{ id }] = (
        await (
          await page.request.get(
            `/api/v1/music-works/${(await work.getAttribute("href"))?.split("/").at(-1)}/versions`,
          )
        ).json()
      ).items as [{ readonly id: string }];
      await page.request.put(`/api/v1/recent-versions/${id}`);
      await page.goto("/");
      await expect(
        page
          .getByRole("region", { name: "最近開過的版本" })
          .getByRole("link", { name: "Music work 0001" })
          .first(),
      ).toBeVisible();
    },
  },
  {
    name: "music-works",
    visitor: false,
    open: async (page) => {
      await page.goto("/search");
      await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(
        50,
      );
    },
  },
  {
    name: "music-work",
    visitor: false,
    open: async (page) => {
      const link = await firstWorkLink(page);
      await page.goto((await link.getAttribute("href")) ?? "");
      await heading(page, "Music work 0001");
    },
  },
  {
    name: "music-work-edit",
    visitor: false,
    open: async (page) => {
      await (await firstWorkLink(page)).click();
      const panel = page.getByRole("dialog", { name: "Music work 0001" });
      await panel.getByRole("button", { name: "編輯", exact: true }).click();
      await expect(panel.getByLabel("詮釋說明")).toBeVisible();
    },
  },
  {
    name: "new-music-work",
    visitor: false,
    open: async (page) => {
      await page.goto("/works/new");
      await page
        .getByRole("textbox", { name: "標題", exact: true })
        .fill("Music work 0001");
      await expect(
        page.getByRole("region", { name: "標題相同的作品" }),
      ).toBeVisible();
    },
  },
  {
    name: "version",
    visitor: false,
    open: async (page) => {
      await (await firstWorkLink(page)).click();
      const link = page
        .getByRole("dialog", { name: "Music work 0001" })
        .getByRole("link", { name: "編號 1", exact: true });
      await page.goto((await link.getAttribute("href")) ?? "");
      await heading(page, "Music work 0001");
    },
  },
  {
    name: "version-lyrics",
    visitor: false,
    open: async (page) => {
      await (await firstWorkLink(page)).click();
      const link = page
        .getByRole("dialog", { name: "Music work 0001" })
        .getByRole("link", { name: "編號 1", exact: true });
      await page.goto(`${await link.getAttribute("href")}/lyrics`);
      await expect(
        page.getByRole("navigation", { name: "段落" }),
      ).toBeVisible();
    },
  },
  {
    name: "version-edit",
    visitor: false,
    open: async (page) => {
      await (await firstWorkLink(page)).click();
      await page
        .getByRole("dialog", { name: "Music work 0001" })
        .getByRole("link", { name: "編號 1", exact: true })
        .click();
      const panel = page.getByRole("dialog", {
        name: "Music work 0001，編號 1",
      });
      await panel.getByRole("button", { name: "編輯", exact: true }).click();
      await expect(panel.getByLabel("版權聲明")).toBeVisible();
    },
  },
  {
    name: "scores",
    visitor: false,
    open: async (page) => {
      await page.goto("/search");
      const first = page.getByRole("main").getByRole("listitem").first();
      await first
        .getByRole("button", { name: "「Music work 0001」的樂譜" })
        .click();
      await expect(
        first.getByRole("form", { name: "上傳樂譜檔" }).first(),
      ).toBeVisible();
    },
  },
  {
    name: "score-reader-and-saved",
    visitor: false,
    open: async (page) => {
      const title = `E2E appearance ${test.info().title}`;
      const list = await createWorkWithScore(page, title);
      await list
        .getByRole("button", { name: `把「${title}」存到裝置` })
        .click();
      await expect(list.getByText(`已把「${title}」存到裝置。`)).toBeVisible();
      await page.goto("/");
      const saved = page.getByRole("region", { name: "已存到裝置" });
      await saved
        .getByRole("button", { name: `「${title}」已存的樂譜` })
        .click();
      await saved.getByRole("link", { name: "打開樂譜：五線譜" }).click();
      await expect(page.getByRole("img", { name: "第 1 頁" })).toBeVisible();
    },
  },
  {
    name: "locale-menu",
    visitor: false,
    open: async (page) => {
      await page.goto("/");
      await heading(page, "首頁");
      await page.getByRole("button", { name: "語言" }).click();
      await expect(
        page.getByRole("option", { name: "English", exact: true }),
      ).toBeVisible();
    },
  },
];

const sameOrigin = (page: Page, url: string) =>
  new URL(url).origin === new URL(page.url()).origin;

for (const screen of screens)
  for (const width of widths)
    for (const scheme of schemes)
      test(`shows ${screen.name} at ${width} px in the ${scheme} theme`, async ({
        page,
      }: {
        readonly page: Page;
      }) => {
        if (screen.visitor)
          await page.context().clearCookies({ name: "__Host-selah_session" });
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ colorScheme: scheme });
        const fonts: string[] = [];
        page.on(
          "request",
          (request: Readonly<Pick<Request, "url" | "resourceType">>) => {
            if (request.resourceType() === "font") fonts.push(request.url());
          },
        );

        await screen.open(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });

        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth,
          ),
        ).toBe(true);
        expect(fonts.filter((url) => !sameOrigin(page, url))).toEqual([]);
        const a11y = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(a11y.violations).toEqual([]);
        await page.screenshot({
          path: test.info().outputPath(`${screen.name}-${width}-${scheme}.png`),
        });
      });
