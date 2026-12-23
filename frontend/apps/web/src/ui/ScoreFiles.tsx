import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import {
  isReadable,
  scoreTypes,
  type ScoreFile,
  type ScoreType,
} from "@selah/core/domain/scoreFile";
import type { Version } from "@selah/core/domain/version";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { DropZone } from "@selah/ui/DropZone";
import { Form } from "@selah/ui/Form";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useEffect, useRef, useState } from "react";
import { errors, LoadError, type Message } from "./errors";
import { textOf } from "./form";
import { searchKey, versionsQuery, type ListVersions } from "./queries";

export type UploadScoreFile = (
  versionId: string,
  scoreType: ScoreType,
  content: Readonly<Blob>,
) => Promise<Result<ScoreFile>>;
/** Draws each page of the score file, labelled by `label`. */
export type ReadScoreFile = (
  fileId: string,
  label: (page: number) => string,
) => Promise<Result<readonly HTMLCanvasElement[]>>;

export interface ScoreFileActions {
  readonly versions: ListVersions;
  /** `null` where members only read, as in the works saved on the device. */
  readonly upload: UploadScoreFile | null;
  readonly read: ReadScoreFile;
}

export const versionName: Message = /*i18n*/ {
  id: "library.scoreFiles.version",
  message: "Catalog number {number}",
};

const messages = {
  loading: /*i18n*/ {
    id: "library.scoreFiles.loading",
    message: "Loading versions…",
  },
  none: /*i18n*/ {
    id: "library.scoreFiles.none",
    message: "No score files yet.",
  },
  read: /*i18n*/ { id: "library.scoreFiles.read", message: "Read {type}" },
  reading: /*i18n*/ {
    id: "library.scoreFiles.reading",
    message: "Opening the score file…",
  },
  page: /*i18n*/ { id: "library.scoreFiles.page", message: "Page {page}" },
  upload: /*i18n*/ {
    id: "library.scoreFiles.upload",
    message: "Upload a PDF score file",
  },
  scoreType: /*i18n*/ {
    id: "library.scoreFiles.scoreType",
    message: "Score type",
  },
  file: /*i18n*/ { id: "library.scoreFiles.file", message: "PDF file" },
  choose: /*i18n*/ {
    id: "library.scoreFiles.choose",
    message: "Choose a PDF file",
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
    message: "Choose a PDF file of at most 50 MB.",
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

export function ScoreReader({
  file,
  read,
}: {
  readonly file: ScoreFile;
  readonly read: ReadScoreFile;
}) {
  const { _ } = useLingui();
  const pages = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"reading" | "shown" | AppErrorKind>(
    "reading",
  );
  useEffect(() => {
    const show = async () => {
      const result = await read(file.id, (page) =>
        _({ ...messages.page, values: { page } }),
      );
      if (result.ok) pages.current?.replaceChildren(...result.value);
      setState(result.ok ? "shown" : result.error.kind);
    };
    void show();
  }, [file.id, read, _]);

  return (
    <section
      aria-label={_({
        ...messages.read,
        values: { type: _(scoreTypeNames[file.scoreType]) },
      })}
    >
      {state === "reading" && (
        <StateView state="loading" title={_(messages.reading)} />
      )}
      {state !== "reading" && state !== "shown" && (
        <StateView state="error" title={_(errors[state])} />
      )}
      <div
        ref={pages}
        className="flex flex-col gap-4 *:h-auto *:max-w-full *:rounded-sm *:border *:border-line *:bg-card"
      />
    </section>
  );
}

interface Upload {
  readonly failure: AppErrorKind | null;
  readonly uploaded?: ScoreType;
}

function UploadForm({
  version,
  upload,
  onUploaded,
}: {
  readonly version: Version;
  readonly upload: UploadScoreFile;
  readonly onUploaded: () => void;
}) {
  const { _ } = useLingui();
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
      onUploaded();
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
        label={_(messages.scoreType)}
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
        acceptedFileTypes={["application/pdf"]}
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

function VersionScores({
  version,
  actions,
  onUploaded,
}: {
  readonly version: Version;
  readonly actions: ScoreFileActions;
  readonly onUploaded: () => void;
}) {
  const { _ } = useLingui();
  const [open, setOpen] = useState<ScoreFile | null>(null);
  const readable = version.scoreFiles.filter(isReadable);

  return (
    <li className="flex flex-col gap-3">
      <SectionHeading
        title={_({
          ...versionName,
          values: { number: version.catalogNumber },
        })}
      />
      {readable.length === 0 && (
        <p className="font-sans text-fs-xs text-ink-mute">{_(messages.none)}</p>
      )}
      {readable.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {readable.map((file) => (
            <Button
              key={file.id}
              variant="secondary"
              onPress={() => setOpen(file)}
            >
              {_({
                ...messages.read,
                values: { type: _(scoreTypeNames[file.scoreType]) },
              })}
            </Button>
          ))}
        </div>
      )}
      {actions.upload && (
        <UploadForm
          version={version}
          upload={actions.upload}
          onUploaded={onUploaded}
        />
      )}
      {open && <ScoreReader key={open.id} file={open} read={actions.read} />}
    </li>
  );
}

export function ScoreFiles({
  musicWorkId,
  actions,
  source = "server",
}: {
  readonly musicWorkId: string;
  readonly actions: ScoreFileActions;
  /** Keeps the versions on the device apart from those on the server in the query cache. */
  readonly source?: "server" | "device";
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const versions = versionsQuery(actions.versions, musicWorkId, source);
  const query = useQuery(versions);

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
          <VersionScores
            key={version.id}
            version={version}
            actions={actions}
            onUploaded={() => {
              void queryClient.invalidateQueries(versions);
              // A search can filter by the score type.
              void queryClient.invalidateQueries({ queryKey: searchKey });
            }}
          />
        ))}
      </ul>
    </div>
  );
}
