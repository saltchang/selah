import { useLingui } from "@lingui/react";
import { DeferredSelect } from "@selah/ui/DeferredSelect";
import { lazy } from "react";
import { localeLabel, nameOf } from "./localeNames";

// Every page shows the language, and few members change it.
const LocaleSelect = lazy(() => import("./LocaleSelect"));

export function LocalePicker() {
  const { _, i18n } = useLingui();
  return (
    <div className="w-56">
      <DeferredSelect label={_(localeLabel)} value={nameOf(i18n.locale)}>
        <LocaleSelect />
      </DeferredSelect>
    </div>
  );
}
