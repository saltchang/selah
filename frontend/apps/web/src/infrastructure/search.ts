import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type { SearchReader } from "@selah/core/application/search";
import type { SearchHit } from "@selah/core/domain/search";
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
  versions: versions.map(({ id, catalog_number, kind, language, key }) => ({
    id,
    catalogNumber: catalog_number,
    kind,
    language,
    key,
  })),
});

type Page = Readonly<{
  themes: readonly Readonly<Schemas["Theme"]>[];
  items: readonly HitItem[];
  next_cursor: string | null;
}>;

export const searchReader = (baseUrl: string, fetch?: Fetch): SearchReader => {
  const client = createApiClient(baseUrl, fetch);
  return {
    search: (text, cursor) =>
      answered(
        client.GET("/api/v1/search", {
          params: {
            query: { q: text, ...(cursor === null ? {} : { cursor }) },
          },
        }),
        (page: Page) => ({
          // A server that is older than the App sends no themes.
          themes: page.themes ?? [],
          items: page.items.map(toHit),
          nextCursor: page.next_cursor,
        }),
      ),
  };
};
