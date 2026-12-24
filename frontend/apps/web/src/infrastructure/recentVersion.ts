import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type { RecentVersionGateway } from "@selah/core/application/recentVersion";
import type { RecentVersion } from "@selah/core/domain/recentVersion";
import { answered, done } from "./problem";

type Item = Readonly<
  Omit<Schemas["RecentVersion"], "music_work"> & {
    music_work: Readonly<Schemas["RecentVersion"]["music_work"]>;
  }
>;

const toRecentVersion = ({
  id,
  catalog_number,
  kind,
  language,
  key,
  music_work,
}: Item): RecentVersion => ({
  work: music_work,
  version: { id, catalogNumber: catalog_number, kind, language, key },
});

/** Reads and records the member's recent versions through the API. */
export const recentVersionGateway = (
  baseUrl: string,
  fetch?: Fetch,
): RecentVersionGateway => {
  const client = createApiClient(baseUrl, fetch);
  return {
    list: () =>
      answered(
        client.GET("/api/v1/recent-versions"),
        ({ items }: Readonly<{ items: readonly Item[] }>) =>
          items.map(toRecentVersion),
      ),
    record: (id) =>
      done(
        client.PUT("/api/v1/recent-versions/{id}", {
          params: { path: { id } },
        }),
      ),
  };
};
