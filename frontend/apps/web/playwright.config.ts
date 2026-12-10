import { defineConfig } from "@playwright/test";
import { memberSession } from "./e2e/admin";

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  use: {
    baseURL: process.env["SELAH_URL"] ?? "http://127.0.0.1:8080",
    // The browser asks for selah's default locale, so the tests read the zh-Hant-TW messages.
    locale: "zh-Hant-TW",
  },
  projects: [
    { name: "setup", testMatch: /\.setup\.ts$/ },
    {
      name: "member",
      dependencies: ["setup"],
      use: { storageState: memberSession },
    },
  ],
});
