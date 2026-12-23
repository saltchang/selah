import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type {
  VersionReader,
  VersionWriter,
} from "@selah/core/application/version";
import type { ScoreFile } from "@selah/core/domain/scoreFile";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type {
  Version,
  VersionFields,
  VersionOfWork,
} from "@selah/core/domain/version";
import { toSummary } from "./library";
import { answered } from "./problem";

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

const toVersionOfWork = (
  record: VersionItem &
    Readonly<{
      music_work: Readonly<Schemas["VersionRecord"]["music_work"]>;
    }>,
): VersionOfWork => ({
  work: toSummary(record.music_work),
  version: toVersion(record),
});

const toChange = ({
  catalogNumber,
  timeSignature,
  lyrics,
  ...change
}: Readonly<Partial<VersionFields>>): Schemas["VersionChange"] => ({
  ...change,
  ...(catalogNumber === undefined ? {} : { catalog_number: catalogNumber }),
  ...(timeSignature === undefined ? {} : { time_signature: timeSignature }),
  ...(lyrics === undefined ? {} : { lyrics: [...lyrics] }),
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
        toVersionOfWork,
      ),
  };
};

export const versionWriter = (
  baseUrl: string,
  fetch?: Fetch,
): VersionWriter => {
  const client = createApiClient(baseUrl, fetch);
  return {
    update: ({ id, revision }, change) =>
      answered(
        client.PATCH("/api/v1/versions/{id}", {
          params: { path: { id }, header: { "If-Match": `"${revision}"` } },
          headers: { "Content-Type": "application/merge-patch+json" },
          body: toChange(change),
        }),
        toVersionOfWork,
      ),
  };
};
