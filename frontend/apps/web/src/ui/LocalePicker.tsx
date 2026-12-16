import { useLingui } from "@lingui/react";
import { activate, locales, type Locale } from "@selah/i18n";
import { Option } from "@selah/ui/Option";
import { Select } from "@selah/ui/Select";

const label = /*i18n*/ { id: "settings.locale", message: "Language" };

const nameOf = (locale: Locale) =>
  new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;

const isLocale = (value: unknown): value is Locale =>
  (locales as readonly unknown[]).includes(value);

export function LocalePicker() {
  const { _, i18n } = useLingui();
  return (
    <div className="w-56">
      <Select
        label={_(label)}
        value={i18n.locale}
        onChange={(value) => {
          if (isLocale(value)) void activate(value);
        }}
      >
        {locales.map((locale) => (
          <Option key={locale} id={locale} lang={locale}>
            {nameOf(locale)}
          </Option>
        ))}
      </Select>
    </div>
  );
}
