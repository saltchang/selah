import type {
  MusicWorkReader,
  MusicWorkWriter,
} from "@selah/core/application/library";
import type { Result } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import { failure, unreachable } from "./problem";

type Item = Readonly<Schemas["MusicWorkItem"]>;

const toSummary = ({ id, title, version_count, revision }: Item) => ({
  id,
  title,
  versionCount: version_count,
  revision,
});

const workOf = async (
  request: Readonly<
    Promise<{
      data?: Item;
      error?: Readonly<{ request_id?: string }>;
      response: Response;
    }>
  >,
): Promise<Result<MusicWorkSummary>> => {
  try {
    const { data, error, response } = await request;
    return data
      ? { ok: true, value: toSummary(data) }
      : failure(response.status, error);
  } catch {
    return unreachable;
  }
};

export const musicWorkReader = (
  baseUrl: string,
  fetch?: Fetch,
): MusicWorkReader => {
  const client = createApiClient(baseUrl, fetch);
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
    get: (id) =>
      workOf(
        client.GET("/api/v1/music-works/{id}", { params: { path: { id } } }),
      ),
  };
};

export const musicWorkWriter = (
  baseUrl: string,
  fetch?: Fetch,
): MusicWorkWriter => {
  const client = createApiClient(baseUrl, fetch);
  return {
    create: (title, idempotencyKey) =>
      workOf(
        client.POST("/api/v1/music-works", {
          params: { header: { "Idempotency-Key": idempotencyKey } },
          body: { title },
        }),
      ),
    update: ({ id, revision }, title) =>
      workOf(
        client.PATCH("/api/v1/music-works/{id}", {
          params: { path: { id }, header: { "If-Match": `"${revision}"` } },
          headers: { "Content-Type": "application/merge-patch+json" },
          body: { title },
        }),
      ),
  };
};
