import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type {
  WorkLinkReader,
  WorkLinkWriter,
} from "@selah/core/application/link";
import type {
  RelatedWork,
  ScripturePassage,
  ScriptureReference,
} from "@selah/core/domain/link";
import { toSummary } from "./library";
import { answered, done } from "./problem";

const toReference = (
  item: Readonly<Schemas["ScriptureReference"]>,
): ScriptureReference => ({
  id: item.id,
  book: item.book,
  startChapter: item.start_chapter,
  startVerse: item.start_verse,
  endChapter: item.end_chapter,
  endVerse: item.end_verse,
});

const toRelated = ({
  id,
  title,
  subtitle,
}: Readonly<Schemas["RelatedWork"]>): RelatedWork => ({ id, title, subtitle });

const toBody = (
  passage: ScripturePassage,
): Schemas["NewScriptureReference"] => ({
  book: passage.book,
  start_chapter: passage.startChapter,
  start_verse: passage.startVerse,
  end_chapter: passage.endChapter,
  end_verse: passage.endVerse,
});

type List<Name extends keyof Schemas> = Readonly<{
  items: readonly Readonly<Schemas[Name]>[];
}>;

export const workLinkReader = (
  baseUrl: string,
  fetch?: Fetch,
): WorkLinkReader => {
  const client = createApiClient(baseUrl, fetch);
  const of = (id: string) => ({ params: { path: { id } } });
  return {
    themes: () =>
      answered(
        client.GET("/api/v1/themes"),
        ({ items }: List<"Theme">) => items,
      ),
    worksWithTheme: (theme, cursor) =>
      answered(
        client.GET("/api/v1/music-works", {
          params: {
            query: { theme, ...(cursor === null ? {} : { cursor }) },
          },
        }),
        ({
          items,
          next_cursor,
        }: List<"MusicWorkItem"> &
          Readonly<{ next_cursor: string | null }>) => ({
          items: items.map(toSummary),
          nextCursor: next_cursor,
        }),
      ),
    themesOf: (workId) =>
      answered(
        client.GET("/api/v1/music-works/{id}/themes", of(workId)),
        ({ items }: List<"Theme">) => items,
      ),
    referencesOf: (workId) =>
      answered(
        client.GET("/api/v1/music-works/{id}/scripture-references", of(workId)),
        ({ items }: List<"ScriptureReference">) => items.map(toReference),
      ),
    relatedTo: (workId) =>
      answered(
        client.GET("/api/v1/music-works/{id}/related-works", of(workId)),
        ({ items }: List<"RelatedWork">) => items.map(toRelated),
      ),
  };
};

export const workLinkWriter = (
  baseUrl: string,
  fetch?: Fetch,
): WorkLinkWriter => {
  const client = createApiClient(baseUrl, fetch);
  return {
    addTheme: (id, name) =>
      answered(
        client.POST("/api/v1/music-works/{id}/themes", {
          params: { path: { id } },
          body: { name },
        }),
        (theme) => theme,
      ),
    removeTheme: (id, theme_id) =>
      done(
        client.DELETE("/api/v1/music-works/{id}/themes/{theme_id}", {
          params: { path: { id, theme_id } },
        }),
      ),
    addReference: (id, passage) =>
      answered(
        client.POST("/api/v1/music-works/{id}/scripture-references", {
          params: { path: { id } },
          body: toBody(passage),
        }),
        toReference,
      ),
    removeReference: (id, reference_id) =>
      done(
        client.DELETE(
          "/api/v1/music-works/{id}/scripture-references/{reference_id}",
          { params: { path: { id, reference_id } } },
        ),
      ),
    relate: (id, music_work_id) =>
      answered(
        client.POST("/api/v1/music-works/{id}/related-works", {
          params: { path: { id } },
          body: { music_work_id },
        }),
        toRelated,
      ),
    unrelate: (id, related_id) =>
      done(
        client.DELETE("/api/v1/music-works/{id}/related-works/{related_id}", {
          params: { path: { id, related_id } },
        }),
      ),
  };
};
