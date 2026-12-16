import type { ReactElement } from "react";
import { I18nProvider as AriaI18nProvider } from "react-aria-components";

export type I18nProviderProps = Readonly<{
  /** A BCP 47 language tag, such as `zh-Hant-TW` or `en`. */
  locale: string;
  children: Readonly<ReactElement>;
}>;

// React Aria Components has its built-in text for zh-TW and zh-CN only, and falls back to the first `zh-` set,
// Simplified Chinese, for a tag with a script such as zh-Hant-TW:
// https://github.com/adobe/react-spectrum/blob/main/packages/%40internationalized/string/src/LocalizedStringDictionary.ts
const ariaLocale = (locale: string): string =>
  new Intl.Locale(locale).maximize().script === "Hant" ? "zh-TW" : locale;

/** Sets the language of the text that React Aria Components has built in, such as the names screen readers read. */
export function I18nProvider({ locale, children }: I18nProviderProps) {
  return (
    <AriaI18nProvider locale={ariaLocale(locale)}>{children}</AriaI18nProvider>
  );
}
