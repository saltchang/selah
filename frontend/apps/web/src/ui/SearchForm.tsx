import { useLingui } from "@lingui/react";
import { cleaned } from "@selah/core/domain/fields";
import { isSearchable } from "@selah/core/domain/search";
import { SearchBox } from "@selah/ui/SearchBox";
import { StateView } from "@selah/ui/StateView";
import { lazy, Suspense } from "react";
import type { SuggestMatches } from "./queries";
import type { SearchParams } from "./searchParams";
import { useOnline } from "./useOnline";

// A page needs it only once the member types in the search box.
const SearchSuggestions = lazy(async () => ({
  default: (await import("./SearchSuggestions")).SearchSuggestions,
}));

const messages = {
  label: /*i18n*/ { id: "search.label", message: "Search the library" },
  placeholder: /*i18n*/ {
    id: "search.placeholder",
    message: "Title, number, name, theme, book or lyrics",
  },
  submit: /*i18n*/ { id: "search.submit", message: "Search" },
  back: /*i18n*/ { id: "common.back", message: "Back" },
  offline: /*i18n*/ {
    id: "search.offline",
    message: "Searching needs a connection.",
  },
  loading: /*i18n*/ { id: "search.loading", message: "Searching…" },
  tooLong: /*i18n*/ {
    id: "search.tooLong",
    message: "Search for at most 200 characters.",
  },
};

/**
 * The search box of the library, with suggestions while the member types. Without a text, it opens the filters alone.
 * `under` is the search of the page of the box.
 */
export function SearchForm({
  text = "",
  suggest,
  under,
  onSearch,
}: Readonly<{
  text?: string;
  suggest: SuggestMatches;
  under?: SearchParams;
  onSearch: (text: string) => void;
}>) {
  const { _ } = useLingui();
  const online = useOnline();
  return (
    <SearchBox
      name="q"
      label={_(messages.label)}
      placeholder={_(messages.placeholder)}
      submitLabel={_(messages.submit)}
      backLabel={_(messages.back)}
      defaultValue={text}
      validate={(typed) => (isSearchable(typed) ? null : _(messages.tooLong))}
      isDisabled={!online}
      description={online ? undefined : _(messages.offline)}
      onSubmit={(typed) => onSearch(cleaned(typed))}
      suggestions={(typed) => (
        <Suspense
          fallback={<StateView state="loading" title={_(messages.loading)} />}
        >
          <SearchSuggestions typed={typed} suggest={suggest} under={under} />
        </Suspense>
      )}
    />
  );
}
