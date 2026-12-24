import { defineConfig } from "@playwright/test";
import { memberSession } from "./e2e/admin";

const baseURL = process.env["SELAH_URL"] ?? "http://localhost:8080";

// The other tests sign in as administrators with a password only, which a server that requires MFA refuses.
const requiresMfa = process.env["SELAH_REQUIRE_MFA"] === "true";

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
  projects: requiresMfa
    ? [{ name: "mfa", testMatch: /mfa\.spec\.ts$/ }]
    : [
        { name: "setup", testMatch: /\.setup\.ts$/ },
        {
          name: "member",
          dependencies: ["setup"],
          testIgnore: /(mfa|speed)\.spec\.ts$/,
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
        // Tests that run beside a measurement slow it down, so it waits for them.
        {
          name: "speed",
          dependencies: ["member", "webkit"],
          testMatch: /speed\.spec\.ts$/,
          use: {
            storageState: memberSession,
            launchOptions: { args: ["--ignore-certificate-errors"] },
          },
        },
      ],
});
