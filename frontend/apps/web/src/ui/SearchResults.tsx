import { useLingui } from "@lingui/react";
import type { PersonSummary } from "@selah/core/domain/person";
import {
  versionsByLanguage,
  type SearchHit,
  type VersionHit,
} from "@selah/core/domain/search";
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
import { PageTitle } from "./PageTitle";
import { loaded, searchKey, type SearchLibrary } from "./queries";
import { inPanel } from "./recordLink";
import { SearchForm } from "./SearchForm";
import { VersionRow } from "./VersionList";
import { languageName } from "./versionLabels";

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
    message: "Try other words of the title, a name, or a number.",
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
  text,
}: Readonly<{
  language: string | null;
  versions: readonly VersionHit[];
  text: string;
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
              link={inPanel(1, text)}
            />
          ))}
        </ul>
      </DisclosurePanel>
    </Disclosure>
  );
}

function Hit({
  hit: { work, versions },
  text,
}: Readonly<{ hit: SearchHit; text: string }>) {
  return (
    <Card padding="none">
      <div className="flex flex-col gap-1 p-5">
        <h2 className="text-fs-xl wrap-anywhere text-ink">
          <Link href={`/works/${work.id}`} routerOptions={inPanel(1, text)}>
            <Highlight text={work.title} match={text} />
          </Link>
        </h2>
        {work.subtitle === null ? null : (
          <p className="text-fs-sm wrap-anywhere text-ink-mute">
            <Highlight text={work.subtitle} match={text} />
          </p>
        )}
      </div>
      <div>
        {versionsByLanguage(versions).map((group) => (
          <LanguageGroup key={group.language} {...group} text={text} />
        ))}
      </div>
    </Card>
  );
}

function FoundPeople({
  people,
  text,
}: Readonly<{ people: readonly PersonSummary[]; text: string }>) {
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
              <Link href={`/people/${id}`} routerOptions={inPanel(1, text)}>
                <Highlight text={name} match={text} />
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

function HitList({
  hits,
  text,
}: Readonly<{ hits: readonly SearchHit[]; text: string }>) {
  if (hits.length === 0) return null;
  return (
    <ul className="flex flex-col gap-4">
      {hits.map((hit) => (
        <li key={hit.work.id}>
          <Hit hit={hit} text={text} />
        </li>
      ))}
    </ul>
  );
}

function Found({
  people,
  hits,
  text,
}: Readonly<{
  people: readonly PersonSummary[];
  hits: readonly SearchHit[];
  text: string;
}>) {
  const { _ } = useLingui();
  if (people.length === 0 && hits.length === 0)
    return (
      <StateView
        state="empty"
        variant="page"
        title={_({ ...messages.empty, values: { text } })}
        description={_(messages.emptyHint)}
      />
    );
  // The server lists the version with exactly the searched number first.
  const exact = hits[0]?.versions.some(
    ({ catalogNumber }) => String(catalogNumber) === text.trim(),
  )
    ? 1
    : 0;
  return (
    <>
      <HitList hits={hits.slice(0, exact)} text={text} />
      {people.length === 0 ? null : <FoundPeople people={people} text={text} />}
      <HitList hits={hits.slice(exact)} text={text} />
    </>
  );
}

function Hits({
  text,
  search,
}: Readonly<{ text: string; search: SearchLibrary }>) {
  const { _ } = useLingui();
  const query = useInfiniteQuery({
    queryKey: [...searchKey, text],
    queryFn: ({ pageParam }: Readonly<{ pageParam: string | null }>) =>
      loaded(search(text, pageParam)),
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
          people={query.data.pages.flatMap((page) => page.people)}
          hits={query.data.pages.flatMap((page) => page.items)}
          text={text}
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

/** The results of a search, or only the search box when `text` is empty. */
export default function SearchResults({
  text,
  search,
  onSearch,
}: Readonly<{
  text: string;
  search: SearchLibrary;
  onSearch: (text: string) => void;
}>) {
  const { _ } = useLingui();
  return (
    <>
      <SearchForm key={text} text={text} onSearch={onSearch} />
      <PageTitle>
        {text === ""
          ? _(messages.title)
          : _({ ...messages.results, values: { text } })}
      </PageTitle>
      {text === "" ? null : <Hits text={text} search={search} />}
    </>
  );
}
