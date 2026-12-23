import { useLingui } from "@lingui/react";
import { MusicWorkItem } from "./MusicWork";
import type { LibraryActions } from "./MusicWorkList";
import { PagedSection } from "./PagedSection";
import { PageTitle } from "./PageTitle";
import { themeWorksKey } from "./queries";
import { SearchForm } from "./SearchForm";

const messages = {
  title: /*i18n*/ {
    id: "library.themeWorks.title",
    message: "Works with the theme “{name}”",
  },
  works: /*i18n*/ { id: "library.musicWorks.title", message: "Music works" },
  loading: /*i18n*/ {
    id: "library.musicWorks.loading",
    message: "Loading music works…",
  },
  empty: /*i18n*/ {
    id: "library.themeWorks.empty",
    message: "No work has this theme.",
  },
};

/** The works that have a theme. */
export default function ThemeWorks({
  name,
  library,
  onSearch,
}: Readonly<{
  name: string;
  library: LibraryActions;
  onSearch: (text: string) => void;
}>) {
  const { _ } = useLingui();
  return (
    <>
      <SearchForm
        suggest={library.suggest}
        under={{ theme: name }}
        onSearch={onSearch}
      />
      <PageTitle>{_({ ...messages.title, values: { name } })}</PageTitle>
      <PagedSection
        title={messages.works}
        loading={messages.loading}
        empty={messages.empty}
        queryKey={[...themeWorksKey, name]}
        load={(cursor) => library.links.worksWithTheme(name, cursor)}
      >
        {(works) => (
          <ul className="flex flex-col gap-3">
            {works.map((work) => (
              <MusicWorkItem
                key={work.id}
                work={work}
                scoreFiles={library.scoreFiles}
                offline={library.offline}
                under={{ theme: name }}
              />
            ))}
          </ul>
        )}
      </PagedSection>
    </>
  );
}
