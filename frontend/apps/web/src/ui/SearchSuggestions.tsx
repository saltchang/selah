import { useLingui } from "@lingui/react";
import { cleaned } from "@selah/core/domain/fields";
import { isSearchable, type Suggested } from "@selah/core/domain/search";
import { Button } from "@selah/ui/Button";
import { Highlight } from "@selah/ui/Highlight";
import { Music, Quote, Sparkles, User } from "@selah/ui/icons";
import { Option } from "@selah/ui/Option";
import {
  SuggestionList,
  Suggestions,
  SuggestionSection,
} from "@selah/ui/SearchBox";
import { StateView } from "@selah/ui/StateView";
import { Thumbnail } from "@selah/ui/Thumbnail";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { reasonOf } from "./errors";
import { linkLabels } from "./linkLabels";
import { loaded, searchKey, type SuggestMatches } from "./queries";
import { inPanel, type RecordLink } from "./recordLink";
import { versionName } from "./ScoreFiles";
import type { SearchParams } from "./searchParams";
import { themeHref } from "./Themes";
import { versionLabels } from "./versionLabels";

const messages = {
  works: /*i18n*/ { id: "library.musicWorks.title", message: "Music works" },
  people: /*i18n*/ { id: "search.people", message: "People" },
  count: /*i18n*/ {
    id: "search.suggestions.count",
    message: "{count, plural, one {# suggestion} other {# suggestions}}",
  },
  move: /*i18n*/ { id: "search.suggestions.move", message: "Move" },
  open: /*i18n*/ { id: "search.suggestions.open", message: "Open" },
  close: /*i18n*/ { id: "search.suggestions.close", message: "Close" },
  loading: /*i18n*/ { id: "search.loading", message: "Searching…" },
  empty: /*i18n*/ {
    id: "search.suggestions.empty",
    message: "No suggestions for “{text}”",
  },
  emptyHint: /*i18n*/ {
    id: "search.suggestions.emptyHint",
    message: "Select Search to search the whole library.",
  },
  tooLong: /*i18n*/ {
    id: "search.tooLong",
    message: "Search for at most 200 characters.",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

const pauseBeforeSuggestions = 150;

/** Waits before the request, so a member who types fast sends one for the last text only. */
const settled = async (signal: Readonly<AbortSignal>) => {
  await new Promise((resolve) => {
    setTimeout(resolve, pauseBeforeSuggestions);
  });
  signal.throwIfAborted();
};

type Row = Readonly<{
  id: string;
  href: string;
  routerOptions?: RecordLink;
  label: string;
  lang?: string;
  description?: string;
}>;

type Section = Readonly<{
  title: string;
  start: Readonly<ReactElement>;
  rows: readonly Row[];
}>;

function useSections(
  { works, people, themes, lyrics }: Suggested,
  under: SearchParams | undefined,
): readonly Section[] {
  const { _ } = useLingui();
  const link = inPanel(1, under);
  const numbered = (number: number) =>
    _({ ...versionName, values: { number } });
  const sections: readonly Section[] = [
    {
      title: _(messages.works),
      start: <Thumbnail icon={Music} shape="circle" />,
      rows: works.map(({ id, title, subtitle, catalogNumber }) => {
        const about = [
          subtitle,
          catalogNumber === null ? null : numbered(catalogNumber),
        ].filter((part) => part !== null);
        return {
          id,
          href: `/works/${id}`,
          routerOptions: link,
          label: title,
          ...(about.length === 0 ? {} : { description: about.join(" · ") }),
        };
      }),
    },
    {
      title: _(messages.people),
      start: <Thumbnail icon={User} shape="circle" tone="neutral" />,
      rows: people.map(({ id, name }) => ({
        id,
        href: `/people/${id}`,
        routerOptions: link,
        label: name,
      })),
    },
    {
      title: _(linkLabels.themes),
      start: <Thumbnail icon={Sparkles} shape="circle" tone="gold" />,
      rows: themes.map(({ id, name }) => ({
        id,
        href: themeHref(name),
        label: name,
      })),
    },
    {
      title: _(versionLabels.lyrics),
      start: <Thumbnail icon={Quote} shape="circle" />,
      rows: lyrics.map(
        ({ versionId, title, catalogNumber, language, excerpt }) => ({
          id: versionId,
          href: `/versions/${versionId}`,
          routerOptions: link,
          label: excerpt,
          ...(language === null ? {} : { lang: language }),
          description: `${title} · ${numbered(catalogNumber)}`,
        }),
      ),
    },
  ];
  return sections.filter(({ rows }) => rows.length > 0);
}

function Found({
  sections,
  text,
}: Readonly<{ sections: readonly Section[]; text: string }>) {
  // The server compares lyrics with one space for each run of spaces, and an excerpt has them so.
  const match = text.replace(/\s+/gu, " ");
  return (
    <SuggestionList>
      {sections.map(({ title, start, rows }) => (
        <SuggestionSection key={title} title={title}>
          {rows.map(({ label, description, ...row }) => (
            <Option
              key={row.id}
              {...row}
              textValue={label}
              start={start}
              description={
                description === undefined ? undefined : (
                  <Highlight text={description} match={match} />
                )
              }
            >
              <Highlight text={label} match={match} />
            </Option>
          ))}
        </SuggestionSection>
      ))}
    </SuggestionList>
  );
}

const nothing: Suggested = { works: [], people: [], themes: [], lyrics: [] };

/** What the library suggests for the text in the search box, by kind. `under` is the search of the page of the box. */
export function SearchSuggestions({
  typed,
  suggest,
  under,
}: Readonly<{
  typed: string;
  suggest: SuggestMatches;
  under: SearchParams | undefined;
}>) {
  const { _ } = useLingui();
  const text = cleaned(typed);
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: [...searchKey, "suggestions", text],
    queryFn: isSearchable(text)
      ? async ({ signal }: Readonly<{ signal: Readonly<AbortSignal> }>) => {
          await settled(signal);
          return loaded(suggest(text));
        }
      : skipToken,
  });
  const sections = useSections(data ?? nothing, under);
  const count = sections.flatMap(({ rows }) => rows).length;

  const content = () => {
    if (!isSearchable(text))
      return <StateView state="error" title={_(messages.tooLong)} />;
    if (data === undefined && isFetching)
      return <StateView state="loading" title={_(messages.loading)} />;
    if (error !== null)
      return (
        <StateView
          state="error"
          title={_(reasonOf(error))}
          action={
            <Button variant="secondary" onPress={() => void refetch()}>
              {_(messages.retry)}
            </Button>
          }
        />
      );
    return count === 0 ? (
      <StateView
        state="empty"
        title={_({ ...messages.empty, values: { text } })}
        description={_(messages.emptyHint)}
      />
    ) : (
      <Found sections={sections} text={text} />
    );
  };
  const isFound = error === null && count > 0;
  return (
    <Suggestions
      announcement={isFound ? _({ ...messages.count, values: { count } }) : ""}
      hints={[
        { keys: ["↑", "↓"], label: _(messages.move) },
        { keys: ["Enter"], label: _(messages.open) },
        { keys: ["Esc"], label: _(messages.close) },
      ]}
    >
      {content()}
    </Suggestions>
  );
}
