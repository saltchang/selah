import { expect, test as setup, type Page } from "@playwright/test";
import { memberSession, setPassword, setupLink, signIn } from "./admin";

const email = "e2e@selah.test";

setup(
  "signs in as the administrator that the other tests use",
  async ({ page }: { readonly page: Page }) => {
    await setPassword(page, setupLink(email));
    await signIn(page, email);

    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
    await page.context().storageState({ path: memberSession });
  },
);
