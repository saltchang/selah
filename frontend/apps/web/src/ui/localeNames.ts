export const localeLabel = /*i18n*/ {
  id: "settings.locale",
  message: "Language",
};

/** The name of a language in the language itself. */
export const nameOf = (locale: string): string =>
  new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
