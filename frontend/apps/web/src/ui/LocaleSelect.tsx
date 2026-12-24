import { useLingui } from "@lingui/react";
import { activate, locales, type Locale } from "@selah/i18n";
import { Option } from "@selah/ui/Option";
import { Select } from "@selah/ui/Select";
import { localeLabel, nameOf } from "./localeNames";

const isLocale = (value: unknown): value is Locale =>
  (locales as readonly unknown[]).includes(value);

/** The list of languages, which opens with the focus. LocalePicker loads it on its own. */
export default function LocaleSelect() {
  const { _, i18n } = useLingui();
  return (
    <Select
      label={_(localeLabel)}
      value={i18n.locale}
      onChange={(value) => {
        if (isLocale(value)) void activate(value);
      }}
      opensOnMount
    >
      {locales.map((locale) => (
        <Option key={locale} id={locale} lang={locale}>
          {nameOf(locale)}
        </Option>
      ))}
    </Select>
  );
}
