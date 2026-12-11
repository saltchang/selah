import { defineConfig } from "@lingui/cli";
import { formatter } from "@lingui/format-po";

export default defineConfig({
  sourceLocale: "en",
  locales: ["zh-Hant-TW", "en"],
  orderBy: "messageId",
  // Without origins, a code change that moves a message does not change the catalogs.
  format: formatter({ origins: false }),
  catalogs: [
    {
      path: "<rootDir>/locales/{locale}",
      include: [
        "<rootDir>/../../apps/web/src",
        "<rootDir>/../../apps/app/src",
        "<rootDir>/../core/src",
      ],
      exclude: ["**/*.test.*"],
    },
  ],
});
