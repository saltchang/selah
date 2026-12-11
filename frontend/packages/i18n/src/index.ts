import { i18n, type Messages } from "@lingui/core";

export { i18n };

export const locales = ["zh-Hant-TW", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "zh-Hant-TW";

const languageAndScript = (tag: string): string => {
  const { language, script } = new Intl.Locale(tag).maximize();
  return `${language}-${script ?? ""}`;
};

// A Linux desktop without a locale gives tags such as "c", which Intl.Locale refuses.
const isValid = (tag: string): boolean => {
  try {
    return Intl.getCanonicalLocales(tag).length > 0;
  } catch {
    return false;
  }
};

export const pickLocale = (languages: readonly string[]): Locale => {
  const wanted = languages.filter(isValid).map(languageAndScript);
  return (
    wanted
      .map((tag) => locales.find((locale) => languageAndScript(locale) === tag))
      .find((locale) => locale !== undefined) ?? defaultLocale
  );
};

const catalogs: Record<Locale, () => Promise<{ messages: Messages }>> = {
  "zh-Hant-TW": () => import("../locales/zh-Hant-TW.po"),
  en: () => import("../locales/en.po"),
};

export const activate = async (locale: Locale): Promise<void> => {
  const { messages } = await catalogs[locale]();
  i18n.loadAndActivate({ locale, messages });
  document.documentElement.lang = locale;
};
