import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  use: { baseURL: process.env["SELAH_URL"] ?? "http://127.0.0.1:8080" },
});
