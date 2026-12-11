import { expect, test } from "vitest";
import { pickLocale } from "./index";

test("picks the first browser language that selah supports", () => {
  expect(pickLocale(["fr-FR", "en-US", "zh-TW"])).toBe("en");
});

test("matches Traditional Chinese by script", () => {
  expect(pickLocale(["zh-Hant-HK"])).toBe("zh-Hant-TW");
});

test("falls back to zh-Hant-TW when no browser language is supported", () => {
  expect(pickLocale(["zh-CN", "fr"])).toBe("zh-Hant-TW");
});

test("skips a language tag that is not valid, such as the C locale of a Linux desktop", () => {
  expect(pickLocale(["c", "en-US"])).toBe("en");
});
