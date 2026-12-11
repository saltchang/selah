import { defineConfig } from "@playwright/test";
import { memberSession } from "./e2e/admin";

const baseURL = process.env["SELAH_URL"] ?? "http://127.0.0.1:8080";

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  use: {
    baseURL,
    // Caddy signs the certificate of localhost with its own certificate authority, which the browser does not trust.
    ignoreHTTPSErrors: baseURL.startsWith("https://localhost"),
    // The browser asks for selah's default locale, so the tests read the zh-Hant-TW messages.
    locale: "zh-Hant-TW",
  },
  projects: [
    { name: "setup", testMatch: /\.setup\.ts$/ },
    {
      name: "member",
      dependencies: ["setup"],
      use: {
        storageState: memberSession,
        // Chromium registers no service worker on a certificate error, even with ignoreHTTPSErrors.
        launchOptions: { args: ["--ignore-certificate-errors"] },
      },
    },
    // Members also use Safari on iPadOS and iOS, so the offline slice runs in WebKit too.
    {
      name: "webkit",
      dependencies: ["setup"],
      testMatch: /offline\.spec\.ts$/,
      use: { browserName: "webkit", storageState: memberSession },
    },
  ],
});
