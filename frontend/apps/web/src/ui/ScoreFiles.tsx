import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import type { DownloadScoreFile } from "@selah/core/application/scoreFile";
import {
  scoreTypes,
  scoreTypesOf,
  type ScoreFile,
  type ScoreType,
} from "@selah/core/domain/scoreFile";
import type { Version } from "@selah/core/domain/version";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { DropZone } from "@selah/ui/DropZone";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useState } from "react";
import { errors, LoadError, type Message } from "./errors";
import { textOf } from "./form";
import {
  searchKey,
  useCanChangeMusicWorks,
  versionRecordsKey,
  versionsKey,
  versionsQuery,
  type CurrentRole,
  type ListVersions,
} from "./queries";
import { useRecordLink } from "./recordLink";
import type { ReadScoreFile } from "./ScoreReader";

export type UploadScoreFile = (
  versionId: string,
  scoreType: ScoreType,
  content: Readonly<Blob>,
) => Promise<Result<ScoreFile>>;

export interface ScoreFileActions {
  readonly versions: ListVersions;
  readonly upload: UploadScoreFile;
  /** Reads from the server, or from the device while the server cannot be reached. */
  readonly read: ReadScoreFile;
  readonly download: DownloadScoreFile;
}

/** The upload of score files, or null for a member who may not change the library. */
export const useScoreUpload = ({
  role,
  scoreFiles,
}: Readonly<{
  role: CurrentRole;
  scoreFiles: ScoreFileActions;
}>): UploadScoreFile | null =>
  useCanChangeMusicWorks(role) ? scoreFiles.upload : null;

export const versionName: Message = /*i18n*/ {
  id: "library.scoreFiles.version",
  message: "Catalog number {number}",
};

export const scoreMessages = {
  none: /*i18n*/ {
    id: "library.scoreFiles.none",
    message: "No score files yet.",
  },
  scoreType: /*i18n*/ {
    id: "library.scoreFiles.scoreType",
    message: "Score type",
  },
  notShown: /*i18n*/ {
    id: "library.score.notShown",
    message: "The score reader shows only PDF files.",
  },
};

const messages = {
  loading: /*i18n*/ {
    id: "library.scoreFiles.loading",
    message: "Loading versions…",
  },
  open: /*i18n*/ {
    id: "library.version.openScoreOfType",
    message: "Open score: {type}",
  },
  upload: /*i18n*/ {
    id: "library.scoreFiles.upload",
    message: "Upload a score file",
  },
  file: /*i18n*/ {
    id: "library.scoreFiles.file",
    message: "PDF, MusicXML or MIDI file",
  },
  choose: /*i18n*/ {
    id: "library.scoreFiles.choose",
    message: "Choose a file",
  },
  remove: /*i18n*/ {
    id: "library.scoreFiles.remove",
    message: "Remove {name}",
  },
  submit: /*i18n*/ { id: "library.scoreFiles.submit", message: "Upload" },
  uploaded: /*i18n*/ {
    id: "library.scoreFiles.uploaded",
    message: "Uploaded the {type}.",
  },
  invalidFile: /*i18n*/ {
    id: "library.scoreFiles.invalidFile",
    message: "Choose a PDF, MusicXML or MIDI file of at most 50 MB.",
  },
};

export const scoreTypeNames: Record<ScoreType, Message> = {
  staff: /*i18n*/ { id: "library.scoreType.staff", message: "staff notation" },
  numbered: /*i18n*/ {
    id: "library.scoreType.numbered",
    message: "numbered notation",
  },
  chord: /*i18n*/ { id: "library.scoreType.chord", message: "chord chart" },
  lead: /*i18n*/ { id: "library.scoreType.lead", message: "lead sheet" },
};

const uploadFailures: Record<AppErrorKind, Message> = {
  ...errors,
  invalid: messages.invalidFile,
};

interface Upload {
  readonly failure: AppErrorKind | null;
  readonly uploaded?: ScoreType;
}

/** Uploads a score file, whose format the server reads from its content. */
export function UploadForm({
  version,
  upload,
  onUploaded,
}: {
  readonly version: Version;
  readonly upload: UploadScoreFile;
  readonly onUploaded?: () => void;
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<readonly Readonly<File>[]>([]);
  const [attempt, submit, pending] = useActionState(
    async (_previous: Upload, form: Readonly<FormData>): Promise<Upload> => {
      const scoreType =
        scoreTypes.find((type) => type === textOf(form, "scoreType")) ??
        "staff";
      const [content] = files;
      if (!content || content.size === 0) return { failure: "invalid" };
      const result = await upload(version.id, scoreType, content);
      if (!result.ok) return { failure: result.error.kind };
      setFiles([]);
      // A search can filter by the score type.
      for (const queryKey of [versionsKey, versionRecordsKey, searchKey])
        void queryClient.invalidateQueries({ queryKey });
      onUploaded?.();
      return { failure: null, uploaded: scoreType };
    },
    { failure: null },
  );

  return (
    <Form action={submit} aria-label={_(messages.upload)}>
      <SectionHeading title={_(messages.upload)} level={3} />
      {attempt.failure && (
        <Banner tone="danger">{_(uploadFailures[attempt.failure])}</Banner>
      )}
      {attempt.uploaded === undefined ? null : (
        <Banner>
          {_({
            ...messages.uploaded,
            values: { type: _(scoreTypeNames[attempt.uploaded]) },
          })}
        </Banner>
      )}
      <Select
        label={_(scoreMessages.scoreType)}
        name="scoreType"
        defaultValue="staff"
      >
        {scoreTypes.map((type) => (
          <Option key={type} id={type}>
            {_(scoreTypeNames[type])}
          </Option>
        ))}
      </Select>
      <DropZone
        variant="inline"
        label={_(messages.file)}
        chooseLabel={_(messages.choose)}
        removeLabel={(name) => _({ ...messages.remove, values: { name } })}
        files={files}
        onFilesChange={setFiles}
        isDisabled={pending}
      />
      <div>
        <Button type="submit" isDisabled={pending}>
          {_(messages.submit)}
        </Button>
      </div>
    </Form>
  );
}

/** The link that opens the score page of a version at one score type. */
export function ScoreLink({
  versionId,
  type,
}: Readonly<{ versionId: string; type: ScoreType }>) {
  const { _ } = useLingui();
  const link = useRecordLink();
  return (
    <Link
      variant="plain"
      href={`/versions/${versionId}/score?type=${type}`}
      routerOptions={link}
    >
      {_({ ...messages.open, values: { type: _(scoreTypeNames[type]) } })}
    </Link>
  );
}

function VersionScores({
  version,
  upload,
}: Readonly<{ version: Version; upload: UploadScoreFile | null }>) {
  const { _ } = useLingui();
  const types = scoreTypesOf(version.scoreFiles);

  return (
    <li className="flex flex-col gap-3">
      <SectionHeading
        title={_({
          ...versionName,
          values: { number: version.catalogNumber },
        })}
      />
      {types.length === 0 ? (
        <p className="font-sans text-fs-xs text-ink-mute">
          {_(scoreMessages.none)}
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {types.map((type) => (
            <ScoreLink key={type} versionId={version.id} type={type} />
          ))}
        </div>
      )}
      {upload && <UploadForm version={version} upload={upload} />}
    </li>
  );
}

export function ScoreFiles({
  musicWorkId,
  versions,
  upload,
  source = "server",
}: Readonly<{
  musicWorkId: string;
  versions: ListVersions;
  /** Null where the member only reads. */
  upload: UploadScoreFile | null;
  /** Keeps the versions on the device apart from those on the server in the query cache. */
  source?: "server" | "device";
}>) {
  const { _ } = useLingui();
  const query = useQuery(versionsQuery(versions, musicWorkId, source));

  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4">
      {query.isLoading && (
        <StateView state="loading" title={_(messages.loading)} />
      )}
      {query.error instanceof LoadError && (
        <StateView state="error" title={_(errors[query.error.appError.kind])} />
      )}
      <ul className="flex flex-col gap-6">
        {query.data?.map((version) => (
          <VersionScores key={version.id} version={version} upload={upload} />
        ))}
      </ul>
    </div>
  );
}
