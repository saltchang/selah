import { useLingui } from "@lingui/react";
import type { Theme } from "@selah/core/domain/link";
import type { SearchPage } from "@selah/core/application/search";
import type { PersonSummary } from "@selah/core/domain/person";
import {
  canSearch,
  countFilters,
  countNamed,
  noFilters,
  versionsByLanguage,
  type SearchHit,
  type SearchQuery,
  type VersionHit,
} from "@selah/core/domain/search";
import { Badge } from "@selah/ui/Badge";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import {
  Disclosure,
  DisclosureHeader,
  DisclosurePanel,
} from "@selah/ui/Disclosure";
import { Highlight } from "@selah/ui/Highlight";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { Thumbnail } from "@selah/ui/Thumbnail";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { reasonOf } from "./errors";
import { focusHeading } from "./focusHeading";
import { linkLabels } from "./linkLabels";
import { MusicWorkActions } from "./MusicWork";
import { MusicWorkList, type LibraryActions } from "./MusicWorkList";
import { PageTitle } from "./PageTitle";
import { loaded, searchKey } from "./queries";
import { inPanel } from "./recordLink";
import { ResultTypes, SearchFilters } from "./SearchFilters";
import { SearchForm } from "./SearchForm";
import { paramsOf } from "./searchParams";
import { ThemeLink } from "./Themes";
import { VersionRow } from "./VersionList";
import { languageName, versionLabels } from "./versionLabels";

const messages = {
  title: /*i18n*/ { id: "search.title", message: "Search" },
  results: /*i18n*/ {
    id: "search.results",
    message: "Search results for “{text}”",
  },
  loading: /*i18n*/ { id: "search.loading", message: "Searching…" },
  loadingMore: /*i18n*/ {
    id: "search.loadingMore",
    message: "Loading more results…",
  },
  empty: /*i18n*/ { id: "search.empty", message: "Nothing found for “{text}”" },
  emptyHint: /*i18n*/ {
    id: "search.emptyHint",
    message:
      "Try other words of the title or the lyrics, a number, a name, a theme or a book of the Bible.",
  },
  noMatch: /*i18n*/ {
    id: "search.noMatch",
    message: "Nothing matches these filters",
  },
  noMatchHint: /*i18n*/ {
    id: "search.noMatchHint",
    message: "Remove some filters, or clear them all.",
  },
  clearFilters: /*i18n*/ {
    id: "search.clearFilters",
    message: "Clear all filters",
  },
  people: /*i18n*/ { id: "search.people", message: "People" },
  noLanguage: /*i18n*/ {
    id: "search.noLanguage",
    message: "Language not filled in",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

function LanguageGroup({
  language,
  versions,
  query,
}: Readonly<{
  language: string | null;
  versions: readonly VersionHit[];
  query: SearchQuery;
}>) {
  const { _, i18n } = useLingui();
  return (
    <Disclosure defaultExpanded>
      <DisclosureHeader>
        {language === null
          ? _(messages.noLanguage)
          : languageName(language, i18n)}
      </DisclosureHeader>
      <DisclosurePanel>
        <ul className="flex flex-col divide-y divide-line">
          {versions.map((version) => (
            <VersionRow
              key={version.id}
              // The header above names the language.
              version={{ ...version, language: null }}
              link={inPanel(1, paramsOf(query))}
            >
              {version.lyricsExcerpt === null ? null : (
                <p className="flex flex-wrap items-baseline gap-2 text-fs-sm text-ink-soft">
                  <Badge tone="gold">{_(versionLabels.lyrics)}</Badge>
                  <span lang={language ?? undefined} className="wrap-anywhere">
                    <Highlight
                      text={version.lyricsExcerpt}
                      // The excerpt has one space for each run of spaces.
                      match={query.text.replace(/\s+/gu, " ")}
                    />
                  </span>
                </p>
              )}
            </VersionRow>
          ))}
        </ul>
      </DisclosurePanel>
    </Disclosure>
  );
}

type Searched = Readonly<{ query: SearchQuery; library: LibraryActions }>;

function Hit({
  hit: { work, versions },
  query,
  library,
}: Readonly<{ hit: SearchHit }> & Searched) {
  const { text, filters } = query;
  return (
    <Card padding="none">
      <div className="flex flex-col gap-1 p-5">
        <h2 className="text-fs-xl wrap-anywhere text-ink">
          <Link
            href={`/works/${work.id}`}
            routerOptions={inPanel(1, paramsOf(query))}
          >
            <Highlight text={work.title} match={text} />
          </Link>
        </h2>
        {work.subtitle === null ? null : (
          <p className="text-fs-sm wrap-anywhere text-ink-mute">
            <Highlight text={work.subtitle} match={text} />
          </p>
        )}
        {filters.themes.length === 0 ? null : (
          <div className="pt-2">
            <MusicWorkActions
              work={work}
              role={library.role}
              scoreFiles={library.scoreFiles}
              offline={library.offline}
            />
          </div>
        )}
      </div>
      <div>
        {versionsByLanguage(versions).map((group) => (
          <LanguageGroup key={group.language} {...group} query={query} />
        ))}
      </div>
    </Card>
  );
}

function FoundPeople({
  people,
  query,
}: Readonly<{ people: readonly PersonSummary[]; query: SearchQuery }>) {
  const { _ } = useLingui();
  return (
    <section aria-label={_(messages.people)} className="flex flex-col gap-3">
      <SectionHeading title={_(messages.people)} />
      <ul className="grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
        {people.map(({ id, name }) => (
          <li
            key={id}
            className="flex items-center gap-3 border-b border-line py-3"
          >
            <Thumbnail
              text={Array.from(name)[0] ?? ""}
              shape="circle"
              tone="neutral"
            />
            <span className="min-w-0 flex-1 wrap-anywhere">
              <Link
                href={`/people/${id}`}
                routerOptions={inPanel(1, paramsOf(query))}
              >
                <Highlight text={name} match={query.text} />
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Calls `onReach` when the member scrolls to less than one screen above it. */
function ScrollEnd({ onReach }: Readonly<{ onReach: () => unknown }>) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (end.current === null) return;
    const observer = new IntersectionObserver(
      (entries: readonly Readonly<{ isIntersecting: boolean }>[]) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) onReach();
      },
      { rootMargin: "0px 0px 100% 0px" },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [onReach]);
  return <div ref={end} />;
}

function ThemeHits({ themes }: Readonly<{ themes: readonly Theme[] }>) {
  const { _ } = useLingui();
  return (
    <section aria-label={_(linkLabels.themes)} className="flex flex-col gap-3">
      <SectionHeading title={_(linkLabels.themes)} size="label" />
      <ul className="flex flex-wrap gap-3">
        {themes.map(({ id, name }) => (
          <li key={id}>
            <ThemeLink name={name} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function HitList({
  hits,
  ...searched
}: Readonly<{ hits: readonly SearchHit[] }> & Searched) {
  if (hits.length === 0) return null;
  return (
    <ul className="flex flex-col gap-4">
      {hits.map((hit) => (
        <li key={hit.work.id}>
          <Hit hit={hit} {...searched} />
        </li>
      ))}
    </ul>
  );
}

type ChangeFilters = Readonly<{
  /** Shows the results of the text with other filters or another type. */
  onFilter: (query: SearchQuery) => void;
}>;

function Nothing({
  query,
  onFilter,
}: Readonly<{ query: SearchQuery }> & ChangeFilters) {
  const { _ } = useLingui();
  const { text, type, filters } = query;
  return type === null && countFilters(filters) === 0 ? (
    <StateView
      state="empty"
      variant="page"
      title={_({ ...messages.empty, values: { text } })}
      description={_(messages.emptyHint)}
    />
  ) : (
    <StateView
      state="empty"
      variant="page"
      title={_(messages.noMatch)}
      description={_(messages.noMatchHint)}
      action={
        <Button
          onPress={() => {
            // The button goes away with the filters.
            focusHeading();
            onFilter({ text, type: null, filters: noFilters });
          }}
        >
          {_(messages.clearFilters)}
        </Button>
      }
    />
  );
}

function Found({
  pages,
  query,
  library,
  onFilter,
}: Readonly<{ pages: readonly SearchPage[] }> & Searched & ChangeFilters) {
  const themes = pages.flatMap((page) => page.themes);
  const people = pages.flatMap((page) => page.people);
  const hits = pages.flatMap((page) => page.items);
  if (themes.length === 0 && people.length === 0 && hits.length === 0)
    return <Nothing query={query} onFilter={onFilter} />;
  // Only the first page sets the place of the people, so they do not move when the next page loads.
  const named = countNamed(pages[0]?.items ?? [], query.text);
  return (
    <>
      {themes.length === 0 ? null : <ThemeHits themes={themes} />}
      <HitList hits={hits.slice(0, named)} query={query} library={library} />
      {people.length === 0 ? null : (
        <FoundPeople people={people} query={query} />
      )}
      <HitList hits={hits.slice(named)} query={query} library={library} />
    </>
  );
}

function Hits({ query: sought, library, onFilter }: Searched & ChangeFilters) {
  const { _ } = useLingui();
  const query = useInfiniteQuery({
    queryKey: [...searchKey, sought],
    queryFn: ({ pageParam }: Readonly<{ pageParam: string | null }>) =>
      loaded(library.search(sought, pageParam)),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const retry = () =>
    void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch());
  const isEnd = !query.hasNextPage || query.isFetching || query.isError;

  return (
    <>
      {query.isLoading && (
        <StateView state="loading" title={_(messages.loading)} />
      )}
      {query.data && (
        <Found
          pages={query.data.pages}
          query={sought}
          library={library}
          onFilter={onFilter}
        />
      )}
      {query.isFetchingNextPage && (
        <StateView
          state="loading"
          variant="row"
          title={_(messages.loadingMore)}
        />
      )}
      {query.error && (
        <StateView
          state="error"
          title={_(reasonOf(query.error))}
          action={
            <Button
              variant="secondary"
              isDisabled={query.isFetching}
              onPress={retry}
            >
              {_(messages.retry)}
            </Button>
          }
        />
      )}
      {isEnd ? null : <ScrollEnd onReach={query.fetchNextPage} />}
    </>
  );
}

/** The results of a search, or all the works without anything to search for. */
export default function SearchResults({
  query,
  library,
  onSearch,
  onFilter,
}: Readonly<{ onSearch: (query: SearchQuery) => void }> &
  Searched &
  ChangeFilters) {
  const { _ } = useLingui();
  const { text, type, filters } = query;
  return (
    <>
      <SearchForm
        key={text}
        text={text}
        suggest={library.suggest}
        under={paramsOf(query)}
        onSearch={(typed) => onSearch({ ...query, text: typed })}
      />
      <PageTitle>
        {text === ""
          ? _(messages.title)
          : _({ ...messages.results, values: { text } })}
      </PageTitle>
      {text === "" ? null : (
        <ResultTypes
          type={type}
          onChange={(picked) => onFilter({ ...query, type: picked })}
        />
      )}
      <SearchFilters
        load={library.searchFilters}
        filters={filters}
        onChange={(changed) => onFilter({ ...query, filters: changed })}
      />
      {canSearch(query) ? (
        <Hits query={query} library={library} onFilter={onFilter} />
      ) : (
        <MusicWorkList library={library} />
      )}
    </>
  );
}
