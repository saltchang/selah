import type { ReactElement } from "react";
import { I18nProvider } from "react-aria-components";

// React Aria has strings for zh-TW and zh-CN but not zh-Hant-TW. For a locale without an exact match it takes the
// first one of the same language, so zh-Hant-TW would get Simplified Chinese. The language and region match.
export const ariaLocale = (locale: string): string => {
  const { language, region } = new Intl.Locale(locale).maximize();
  return region === undefined ? language : `${language}-${region}`;
};

/** Sets the language of the text that React Aria Components builds in, such as the names that screen readers read. */
export function LocaleProvider({
  locale,
  children,
}: Readonly<{ locale: string; children: Readonly<ReactElement> }>) {
  return <I18nProvider locale={ariaLocale(locale)}>{children}</I18nProvider>;
}
