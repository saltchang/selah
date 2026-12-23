import { useLingui } from "@lingui/react";
import { cleaned } from "@selah/core/domain/fields";
import { isSearchable } from "@selah/core/domain/search";
import { Button } from "@selah/ui/Button";
import { SearchField } from "@selah/ui/SearchField";
import { textOf } from "./form";
import { useOnline } from "./useOnline";

const messages = {
  label: /*i18n*/ { id: "search.label", message: "Search the library" },
  placeholder: /*i18n*/ {
    id: "search.placeholder",
    message: "Title, number, name, theme, book or lyrics",
  },
  submit: /*i18n*/ { id: "search.submit", message: "Search" },
  offline: /*i18n*/ {
    id: "search.offline",
    message: "Searching needs a connection.",
  },
  tooLong: /*i18n*/ {
    id: "search.tooLong",
    message: "Search for at most 200 characters.",
  },
};

/**
 * The search box of the library. Without a text, it opens the filters alone. The browser submits the form, so the Enter
 * that ends an IME composition does not.
 */
export function SearchForm({
  text = "",
  onSearch,
}: Readonly<{ text?: string; onSearch: (text: string) => void }>) {
  const { _ } = useLingui();
  const online = useOnline();
  return (
    <search>
      <form
        className="flex items-start gap-3"
        action={(data: Readonly<FormData>) => {
          onSearch(cleaned(textOf(data, "q")));
        }}
      >
        <div className="min-w-0 flex-1">
          <SearchField
            name="q"
            label={_(messages.label)}
            isLabelHidden
            placeholder={_(messages.placeholder)}
            defaultValue={text}
            validate={(typed) =>
              isSearchable(typed) ? null : _(messages.tooLong)
            }
            isDisabled={!online}
            description={online ? undefined : _(messages.offline)}
          />
        </div>
        <Button type="submit" isDisabled={!online}>
          {_(messages.submit)}
        </Button>
      </form>
    </search>
  );
}
