import type { ReactElement } from "react";
import { I18nProvider } from "react-aria-components";

// React Aria Components look up their strings by language, then take the first region of that language, so
// zh-Hant-TW would get the zh-CN strings. A locale with the Hant script uses the zh-TW strings instead.
export const ariaLocaleOf = (locale: string): string =>
  new Intl.Locale(locale).maximize().script === "Hant" ? "zh-TW" : locale;

export type LocaleProviderProps = Readonly<{
  /** A BCP 47 language tag, such as `zh-Hant-TW` or `en`. */
  locale: string;
  children: Readonly<ReactElement>;
}>;

/** Sets the locale of the text that React Aria Components show and announce, such as screen reader labels. */
export function LocaleProvider({
  locale,
  children,
}: Readonly<LocaleProviderProps>) {
  return <I18nProvider locale={ariaLocaleOf(locale)}>{children}</I18nProvider>;
}
