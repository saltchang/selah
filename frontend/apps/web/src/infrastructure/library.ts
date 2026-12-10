import type { MusicWorkReader } from "@selah/core/application/library";
import type { AppErrorKind } from "@selah/core/application/result";
import { createApiClient, type Schemas } from "@selah/api-client";

const errorKinds: Partial<Record<number, AppErrorKind>> = {
  400: "invalid",
  422: "invalid",
  503: "unavailable",
};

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
          : {
              ok: false,
              error: {
                kind: errorKinds[response.status] ?? "unexpected",
                requestId: error?.request_id,
              },
            };
      } catch {
        return { ok: false, error: { kind: "unavailable" } };
      }
    },
  };
};
