import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type { SearchReader } from "@selah/core/application/search";
import type {
  FilterOptions,
  SearchHit,
  SearchQuery,
} from "@selah/core/domain/search";
import { toPersonSummary } from "./person";
import { answered } from "./problem";

type HitItem = Readonly<{
  music_work: Readonly<Schemas["MusicWorkHit"]>;
  versions: readonly Readonly<Schemas["VersionHit"]>[];
}>;

const toHit = ({ music_work, versions }: HitItem): SearchHit => ({
  work: {
    id: music_work.id,
    title: music_work.title,
    subtitle: music_work.subtitle,
  },
  versions: versions.map((version) => ({
    id: version.id,
    catalogNumber: version.catalog_number,
    kind: version.kind,
    language: version.language,
    key: version.key,
    // A server that is older than the App does not search the lyrics.
    lyricsExcerpt: version.lyrics_excerpt ?? null,
  })),
});

type Page = Readonly<{
  themes?: readonly Readonly<Schemas["Theme"]>[];
  people?: readonly Readonly<Schemas["PersonItem"]>[];
  items: readonly HitItem[];
  next_cursor: string | null;
}>;

type Found = Readonly<{
  music_works: readonly Readonly<Schemas["MusicWorkSuggestion"]>[];
  people: readonly Readonly<Schemas["PersonItem"]>[];
  themes: readonly Readonly<Schemas["Theme"]>[];
  lyrics: readonly Readonly<Schemas["LyricsSuggestion"]>[];
}>;

type OptionsItem = Readonly<{
  keys: readonly string[];
  bpm: Readonly<Schemas["BpmBounds"]> | null;
  time_signatures: readonly string[];
  languages: readonly string[];
  themes: readonly string[];
  score_types: readonly string[];
}>;

const toOptions = (item: OptionsItem): FilterOptions => ({
  keys: item.keys,
  timeSignatures: item.time_signatures,
  languages: item.languages,
  themes: item.themes,
  scoreTypes: item.score_types,
  bpm: item.bpm,
});

const listed = <T extends string>(name: T, values: readonly string[]) =>
  values.length === 0 ? {} : { [name]: values };

/** The parameters of the query, without those that have no value. */
const parametersOf = ({ text, type, filters }: SearchQuery) => ({
  ...(text === "" ? {} : { q: text }),
  ...(type === null ? {} : { type }),
  ...listed("key", filters.keys),
  ...listed("time_signature", filters.timeSignatures),
  ...listed("language", filters.languages),
  ...listed("theme", filters.themes),
  ...listed("score_type", filters.scoreTypes),
  ...(filters.bpm?.min == null ? {} : { min_bpm: filters.bpm.min }),
  ...(filters.bpm?.max == null ? {} : { max_bpm: filters.bpm.max }),
});

export const searchReader = (baseUrl: string, fetch?: Fetch): SearchReader => {
  const client = createApiClient(baseUrl, fetch);
  return {
    search: (query, cursor) =>
      answered(
        client.GET("/api/v1/search", {
          params: {
            query: {
              ...parametersOf(query),
              ...(cursor === null ? {} : { cursor }),
            },
          },
        }),
        (page: Page) => ({
          // A server that is older than the App sends no themes and no people.
          themes: page.themes ?? [],
          people: (page.people ?? []).map(toPersonSummary),
          items: page.items.map(toHit),
          nextCursor: page.next_cursor,
        }),
      ),
    suggest: (text) =>
      answered(
        client.GET("/api/v1/search/suggestions", {
          params: { query: { q: text } },
        }),
        (found: Found) => ({
          works: found.music_works.map((work) => ({
            id: work.id,
            title: work.title,
            subtitle: work.subtitle,
            catalogNumber: work.catalog_number,
          })),
          people: found.people.map(toPersonSummary),
          themes: found.themes,
          lyrics: found.lyrics.map((version) => ({
            versionId: version.version_id,
            title: version.title,
            catalogNumber: version.catalog_number,
            language: version.language,
            excerpt: version.lyrics_excerpt,
          })),
        }),
      ),
    filters: () => answered(client.GET("/api/v1/search/filters"), toOptions),
  };
};
