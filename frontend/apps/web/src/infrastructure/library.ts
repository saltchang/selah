import type {
  MusicWorkReader,
  MusicWorkWriter,
} from "@selah/core/application/library";
import type { MusicWork, NewMusicWork } from "@selah/core/domain/library";
import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import { toNewVersion } from "./versionBody";
import { answered, done, failure, unreachable } from "./problem";

type Item = Readonly<Schemas["MusicWorkItem"]>;

export const toSummary = ({ id, title, version_count, revision }: Item) => ({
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
      answered(
        client.GET("/api/v1/music-works/{id}", { params: { path: { id } } }),
        toWork,
      ),
  };
};

const toNewWork = ({
  version,
  ...work
}: NewMusicWork): Schemas["NewMusicWork"] => ({
  ...work,
  version: toNewVersion(version),
});

export const musicWorkWriter = (
  baseUrl: string,
  fetch?: Fetch,
): MusicWorkWriter => {
  const client = createApiClient(baseUrl, fetch);
  return {
    create: (work, idempotencyKey) =>
      answered(
        client.POST("/api/v1/music-works", {
          params: { header: { "Idempotency-Key": idempotencyKey } },
          body: toNewWork(work),
        }),
        toSummary,
      ),
    update: ({ id, revision }, change) =>
      answered(
        client.PATCH("/api/v1/music-works/{id}", {
          params: { path: { id }, header: { "If-Match": `"${revision}"` } },
          headers: { "Content-Type": "application/merge-patch+json" },
          body: change,
        }),
        toWork,
      ),
    delete: (id) =>
      done(
        client.DELETE("/api/v1/music-works/{id}", { params: { path: { id } } }),
      ),
  };
};
