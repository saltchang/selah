import type { MusicWorkReader } from "@selah/core/application/library";
import { createApiClient, type Schemas } from "@selah/api-client";
import { failure, unreachable } from "./problem";

const toSummary = ({
  id,
  title,
  version_count,
}: Readonly<Schemas["MusicWorkItem"]>) => ({
  id,
  title,
  versionCount: version_count,
});

export const musicWorkReader = (baseUrl: string): MusicWorkReader => {
  const client = createApiClient(baseUrl);
  return {
    list: async (cursor) => {
      try {
        const { data, error, response } = await client.GET(
          "/api/v1/music-works",
          {
            params: { query: cursor === null ? {} : { cursor } },
          },
        );
        return data
          ? {
              ok: true,
              value: {
                items: data.items.map(toSummary),
                nextCursor: data.next_cursor,
              },
            }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
  };
};
