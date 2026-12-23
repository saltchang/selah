import type {
  MusicWorkReader,
  MusicWorkWriter,
} from "@selah/core/application/library";
import type { Result } from "@selah/core/application/result";
import type { MusicWork } from "@selah/core/domain/library";
import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import { failure, unreachable } from "./problem";

type Item = Readonly<Schemas["MusicWorkItem"]>;

const toSummary = ({ id, title, version_count, revision }: Item) => ({
  id,
  title,
  versionCount: version_count,
  revision,
});

const toWork = (work: Readonly<Schemas["MusicWork"]>): MusicWork => ({
  ...toSummary(work),
  // A server that is older than the App sends no details.
  subtitle: work.subtitle ?? null,
  year: work.year ?? null,
  background: work.background ?? null,
  interpretation: work.interpretation ?? null,
});

const workOf = async <Body, Work>(
  request: Readonly<
    Promise<{
      data?: Body;
      error?: Readonly<{ request_id?: string }>;
      response: Response;
    }>
  >,
  toValue: (body: Body) => Work,
): Promise<Result<Work>> => {
  try {
    const { data, error, response } = await request;
    return data
      ? { ok: true, value: toValue(data) }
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
        toWork,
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
        toSummary,
      ),
    update: ({ id, revision }, change) =>
      workOf(
        client.PATCH("/api/v1/music-works/{id}", {
          params: { path: { id }, header: { "If-Match": `"${revision}"` } },
          headers: { "Content-Type": "application/merge-patch+json" },
          body: change,
        }),
        toWork,
      ),
  };
};
