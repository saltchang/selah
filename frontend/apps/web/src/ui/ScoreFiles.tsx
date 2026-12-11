import { useLingui } from "@lingui/react";
import type { listVersions } from "@selah/core/application/scoreFile";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import {
  isReadable,
  scoreTypes,
  type ScoreFile,
  type ScoreType,
  type Version,
} from "@selah/core/domain/scoreFile";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useEffect, useRef, useState } from "react";
import { errors, LoadError, type Message } from "./errors";
import { textOf } from "./form";

export type ListVersions = ReturnType<typeof listVersions>;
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

const messages = {
  loading: /*i18n*/ {
    id: "library.scoreFiles.loading",
    message: "Loading versions…",
  },
  version: /*i18n*/ {
    id: "library.scoreFiles.version",
    message: "Catalog number {number}",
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

const scoreTypeNames: Record<ScoreType, Message> = {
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

function ScoreReader({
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
      {state === "reading" && <p>{_(messages.reading)}</p>}
      {state !== "reading" && state !== "shown" && (
        <p role="alert">{_(errors[state])}</p>
      )}
      <div ref={pages} />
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
  const file = useRef<HTMLInputElement>(null);
  const [attempt, submit, pending] = useActionState(
    async (_previous: Upload, form: Readonly<FormData>): Promise<Upload> => {
      const scoreType =
        scoreTypes.find((type) => type === textOf(form, "scoreType")) ??
        "staff";
      const content = file.current?.files?.[0];
      if (!content || content.size === 0) return { failure: "invalid" };
      const result = await upload(version.id, scoreType, content);
      if (!result.ok) return { failure: result.error.kind };
      onUploaded();
      return { failure: null, uploaded: scoreType };
    },
    { failure: null },
  );
  const id = `upload-${version.id}`;

  return (
    <form action={submit} aria-labelledby={id}>
      <h3 id={id}>{_(messages.upload)}</h3>
      {attempt.failure && (
        <p role="alert">{_(uploadFailures[attempt.failure])}</p>
      )}
      {attempt.uploaded && (
        <output>
          {_({
            ...messages.uploaded,
            values: { type: _(scoreTypeNames[attempt.uploaded]) },
          })}
        </output>
      )}
      <p>
        <label htmlFor={`${id}-type`}>{_(messages.scoreType)}</label>{" "}
        <select id={`${id}-type`} name="scoreType">
          {scoreTypes.map((type) => (
            <option key={type} value={type}>
              {_(scoreTypeNames[type])}
            </option>
          ))}
        </select>{" "}
        <label htmlFor={`${id}-file`}>{_(messages.file)}</label>{" "}
        <input
          id={`${id}-file`}
          name="file"
          type="file"
          accept="application/pdf"
          required
          ref={file}
        />{" "}
        <button type="submit" disabled={pending}>
          {_(messages.submit)}
        </button>
      </p>
    </form>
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
    <li>
      <h2>
        {_({ ...messages.version, values: { number: version.catalogNumber } })}
      </h2>
      {readable.length === 0 && <p>{_(messages.none)}</p>}
      {readable.map((file) => (
        <button key={file.id} type="button" onClick={() => setOpen(file)}>
          {_({
            ...messages.read,
            values: { type: _(scoreTypeNames[file.scoreType]) },
          })}
        </button>
      ))}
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
  const queryKey = ["versions", source, musicWorkId];
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const result = await actions.versions(musicWorkId);
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
  });

  return (
    <div>
      {query.isLoading && <p>{_(messages.loading)}</p>}
      {query.error instanceof LoadError && (
        <p role="alert">{_(errors[query.error.appError.kind])}</p>
      )}
      <ul>
        {query.data?.map((version) => (
          <VersionScores
            key={version.id}
            version={version}
            actions={actions}
            onUploaded={() => void queryClient.invalidateQueries({ queryKey })}
          />
        ))}
      </ul>
    </div>
  );
}
