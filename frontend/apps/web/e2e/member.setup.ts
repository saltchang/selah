import { test as setup, type Page } from "@playwright/test";
import {
  expectHome,
  memberSession,
  setPassword,
  setupLink,
  signIn,
} from "./admin";

const email = "e2e@selah.test";

setup(
  "signs in as the administrator that the other tests use",
  async ({ page }: { readonly page: Page }) => {
    await setPassword(page, setupLink(email));
    await signIn(page, email);

    await expectHome(page);
    await page.context().storageState({ path: memberSession });
  },
);
