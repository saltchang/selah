import { useLingui } from "@lingui/react";
import { activate, locales, type Locale } from "@selah/i18n";
import { useRef } from "react";

const label = /*i18n*/ { id: "settings.locale", message: "Language" };

const nameOf = (locale: Locale) =>
  new Intl.DisplayNames([locale], { type: "language" }).of(locale);

const isLocale = (value = ""): value is Locale =>
  (locales as readonly string[]).includes(value);

export function LocalePicker() {
  const { _, i18n } = useLingui();
  const select = useRef<HTMLSelectElement>(null);
  const change = () => {
    const value = select.current?.value;
    if (isLocale(value)) void activate(value);
  };
  return (
    <label>
      {_(label)}{" "}
      <select ref={select} value={i18n.locale} onChange={change}>
        {locales.map((locale) => (
          <option key={locale} value={locale} lang={locale}>
            {nameOf(locale)}
          </option>
        ))}
      </select>
    </label>
  );
}
