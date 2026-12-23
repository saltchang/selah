import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type {
  VersionReader,
  VersionWriter,
} from "@selah/core/application/version";
import type { ScoreFile } from "@selah/core/domain/scoreFile";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type { Version, VersionDetails } from "@selah/core/domain/version";
import { toSummary } from "./library";
import { toChange, toNewVersion } from "./versionBody";
import { answered, done } from "./problem";

export const toScoreFile = ({
  id,
  score_type,
  format,
  size,
}: Readonly<Schemas["ScoreFileItem"]>): ScoreFile => ({
  id,
  scoreType: score_type,
  format,
  size,
});

type VersionItem = Readonly<
  Omit<Schemas["Version"], "lyrics" | "score_files"> & {
    lyrics: readonly Readonly<Schemas["LyricSection"]>[];
    score_files: readonly Readonly<Schemas["ScoreFileItem"]>[];
  }
>;

export const toVersion = (item: VersionItem): Version => ({
  id: item.id,
  catalogNumber: item.catalog_number,
  // A server that is older than the App sends none of the fields from here to the revision.
  kind: item.kind ?? undescribedVersion.kind,
  language: item.language ?? null,
  key: item.key ?? null,
  timeSignature: item.time_signature ?? null,
  bpm: item.bpm ?? null,
  copyright: item.copyright ?? null,
  lyrics: item.lyrics ?? undescribedVersion.lyrics,
  revision: item.revision ?? undescribedVersion.revision,
  scoreFiles: item.score_files.map(toScoreFile),
});

const toVersionDetails = (
  record: VersionItem &
    Readonly<{
      music_work: Readonly<Schemas["VersionRecord"]["music_work"]>;
    }>,
): VersionDetails => ({
  work: toSummary(record.music_work),
  version: toVersion(record),
});

export const versionReader = (
  baseUrl: string,
  fetch?: Fetch,
): VersionReader => {
  const client = createApiClient(baseUrl, fetch);
  return {
    get: (id) =>
      answered(
        client.GET("/api/v1/versions/{id}", { params: { path: { id } } }),
        toVersionDetails,
      ),
  };
};

export const versionWriter = (
  baseUrl: string,
  fetch?: Fetch,
): VersionWriter => {
  const client = createApiClient(baseUrl, fetch);
  return {
    create: (musicWorkId, version, idempotencyKey) =>
      answered(
        client.POST("/api/v1/music-works/{id}/versions", {
          params: {
            path: { id: musicWorkId },
            header: { "Idempotency-Key": idempotencyKey },
          },
          body: toNewVersion(version),
        }),
        toVersionDetails,
      ),
    update: ({ id, revision }, change) =>
      answered(
        client.PATCH("/api/v1/versions/{id}", {
          params: { path: { id }, header: { "If-Match": `"${revision}"` } },
          headers: { "Content-Type": "application/merge-patch+json" },
          body: toChange(change),
        }),
        toVersionDetails,
      ),
    delete: (id) =>
      done(
        client.DELETE("/api/v1/versions/{id}", { params: { path: { id } } }),
      ),
  };
};
