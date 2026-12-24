import { expect, type CDPSession, type Page } from "@playwright/test";
import { createWork, onlyVersion, scorePages, uploadScore } from "./fields";

export type WithPage = Readonly<{ page: Page }>;

export const createVersion = async (page: Page, title: string) =>
  onlyVersion(page, await createWork(page, title));

/** Creates a version with a staff PDF of three pages and a chord PDF of one. Resolves to the path of its score. */
export const createScore = async (
  page: Page,
  title: string,
): Promise<string> => {
  const { id } = await createVersion(page, title);
  await uploadScore(page, id, "staff", scorePages(3));
  await uploadScore(page, id, "chord", scorePages(1));
  return `/versions/${id}/score`;
};

export const touch = (
  session: Readonly<Pick<CDPSession, "send">>,
  type: "touchStart" | "touchMove" | "touchEnd",
  touchPoints: readonly Readonly<{ x: number; y: number }>[],
) =>
  session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: [...touchPoints],
  });

const sheet = (page: Page, shown: number) =>
  page
    .locator("[role=tabpanel]:not([inert])")
    .getByRole("img", { name: `第 ${shown} 頁` });

/** Checks that service mode shows the page. */
export const showsPage = async (page: Page, shown: number, count = 3) => {
  // The score opens and draws its first page in up to 10 seconds on a busy machine.
  const timeout = 15_000;
  await expect(page.getByRole("progressbar", { name: "頁面" })).toHaveAttribute(
    "aria-valuetext",
    `第 ${shown} 頁，共 ${count} 頁`,
    { timeout },
  );
  await expect(sheet(page, shown)).toBeInViewport({ ratio: 0.9, timeout });
};

export const startButton = (page: Page) =>
  page.getByRole("button", { name: "服事模式", exact: true });
