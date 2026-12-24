import type { ScoreFileContent } from "@selah/core/application/offline";
import type {
  ScoreFileReader,
  ScoreFileWriter,
} from "@selah/core/application/scoreFile";
import { createApiClient, type Fetch } from "@selah/api-client";
import { failure, unreachable } from "./problem";
import { toScoreFile, toVersion } from "./version";

/** Downloads the bytes of a score file. */
export const scoreFileContent = (
  baseUrl: string,
  fetch?: Fetch,
): ScoreFileContent<Readonly<ArrayBuffer>> => {
  const client = createApiClient(baseUrl, fetch);
  return async (id) => {
    try {
      const { data, error, response } = await client.GET(
        "/api/v1/score-files/{id}/content",
        { params: { path: { id } }, parseAs: "arrayBuffer" },
      );
      return data ? { ok: true, value: data } : failure(response.status, error);
    } catch {
      return unreachable;
    }
  };
};

export const scoreFileReader = (
  baseUrl: string,
  fetch?: Fetch,
): ScoreFileReader => {
  const client = createApiClient(baseUrl, fetch);
  return {
    versions: async (id) => {
      try {
        const { data, error, response } = await client.GET(
          "/api/v1/music-works/{id}/versions",
          { params: { path: { id } } },
        );
        return data
          ? {
              ok: true,
              value: data.items.map(toVersion),
            }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
  };
};

export const scoreFileWriter = (
  baseUrl: string,
  fetch?: Fetch,
): ScoreFileWriter<Readonly<Blob>> => {
  const client = createApiClient(baseUrl, fetch);
  return {
    upload: async (id, scoreType, content) => {
      try {
        const { data, error, response } = await client.PUT(
          "/api/v1/versions/{id}/score-files/{score_type}",
          {
            params: { path: { id, score_type: scoreType } },
            // The contract types a binary body as a string; the request sends the file's bytes as they are.
            body: content as unknown as string,
            bodySerializer: (body) => body,
            // The server ignores it, and decides the format from the content.
            headers: { "Content-Type": "application/pdf" },
          },
        );
        return data
          ? { ok: true, value: toScoreFile(data) }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
  };
};
