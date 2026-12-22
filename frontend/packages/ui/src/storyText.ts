// The sample text of the component stories in the two languages of the locale toolbar. A story reads it while its
// module loads, so .storybook/preview.tsx loads the page again when the toolbar picks the other language.
const globals = new URLSearchParams(window.location.search).get("globals");

export const textLocale =
  globals?.split(";").includes("locale:en") === true ? "en" : "zh-Hant-TW";

export const text = (chinese: string, english: string): string =>
  textLocale === "en" ? english : chinese;
