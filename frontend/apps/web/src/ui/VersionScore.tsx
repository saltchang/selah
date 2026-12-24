import { useLingui } from "@lingui/react";
import type { AppErrorKind } from "@selah/core/application/result";
import type { DownloadScoreFile } from "@selah/core/application/scoreFile";
import {
  isReadable,
  scoreFileName,
  scoreTypes,
  scoreTypesOf,
  scoreTypeToShow,
  type ScoreFile,
  type ScoreType,
} from "@selah/core/domain/scoreFile";
import type { VersionOfWork } from "@selah/core/domain/version";
import { Badge } from "@selah/ui/Badge";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { Link } from "@selah/ui/Link";
import { StateView } from "@selah/ui/StateView";
import { Tab, TabList, TabPanel, Tabs } from "@selah/ui/Tabs";
import { Download } from "@selah/ui/icons";
import { useState } from "react";
import { errors } from "./errors";
import { useVersion, VersionBreadcrumbs, versionStates } from "./FoundVersion";
import type { LibraryActions } from "./MusicWorkList";
import { useRecordOpened } from "./RecentVersions";
import { readOnly, RecordDetail, type RecordPlace } from "./RecordDetail";
import { useRecordLink } from "./recordLink";
import {
  scoreMessages,
  scoreTypeNames,
  UploadForm,
  useScoreUpload,
} from "./ScoreFiles";
import { ScoreReader, type ReadScoreFile } from "./ScoreReader";
import type { ScorePlace } from "./scorePlace";
import { lyricsOnly } from "./versionLabels";

const messages = {
  score: /*i18n*/ { id: "library.score.title", message: "Score" },
  files: /*i18n*/ { id: "library.score.files", message: "Score files" },
  download: /*i18n*/ { id: "library.score.download", message: "Download" },
  downloadFormat: /*i18n*/ {
    id: "library.score.downloadFormat",
    message: "Download {format}",
  },
  needsConnection: /*i18n*/ {
    id: "library.score.needsConnection",
    message: "The download needs a connection",
  },
};

type FilesProps = Readonly<{
  known: VersionOfWork;
  type: ScoreType;
  /** Null while the server cannot be reached. */
  download: DownloadScoreFile | null;
}>;

/** The files of one score type, which the member downloads. */
function Files({ known: { work, version }, type, download }: FilesProps) {
  const { _ } = useLingui();
  const [failure, setFailure] = useState<AppErrorKind | null>(null);
  const typeName = _(scoreTypeNames[type]);
  const save = async ({ id, format }: ScoreFile, start: DownloadScoreFile) => {
    setFailure(null);
    const name = scoreFileName(
      { catalogNumber: version.catalogNumber, title: work.title },
      typeName,
      format,
    );
    const result = await start(id, name);
    if (!result.ok) setFailure(result.error.kind);
  };
  return (
    <div className="flex flex-col gap-3">
      {failure && <Banner tone="danger">{_(errors[failure])}</Banner>}
      <ul
        aria-label={_(messages.files)}
        className="flex flex-col divide-y divide-line border-y border-line"
      >
        {version.scoreFiles
          .filter(({ scoreType }) => scoreType === type)
          .map((file) => {
            const format = file.format.toUpperCase();
            return (
              <li key={file.id} className="flex items-center gap-3 py-3">
                <span className="flex-1 text-fs-md">{typeName}</span>
                <Badge>{format}</Badge>
                {download === null ? (
                  <span className="text-fs-sm text-ink-mute">
                    {_(messages.needsConnection)}
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    aria-label={_({
                      ...messages.downloadFormat,
                      values: { format },
                    })}
                    onPress={() => void save(file, download)}
                  >
                    <>
                      <Icon icon={Download} />
                      {_(messages.download)}
                    </>
                  </Button>
                )}
              </li>
            );
          })}
      </ul>
    </div>
  );
}

function Score({
  known,
  type,
  onTypeChange,
  read,
  download,
  startPage,
  onStartService,
}: Omit<FilesProps, "type"> &
  Readonly<{
    type: ScoreType | undefined;
    onTypeChange: (type: ScoreType) => void;
    read: ReadScoreFile;
    startPage: number;
    onStartService: (place: ScorePlace) => void;
  }>) {
  const { _ } = useLingui();
  const { scoreFiles } = known.version;
  const types = scoreTypesOf(scoreFiles);
  const shown = scoreTypeToShow(scoreFiles, type);
  if (shown === undefined)
    return <StateView state="empty" title={_(scoreMessages.none)} />;
  const file = scoreFiles.find(
    (candidate) => candidate.scoreType === shown && isReadable(candidate),
  );
  return (
    <Tabs
      variant="segmented"
      selectedKey={shown}
      onSelectionChange={(key: Readonly<string | number>) => {
        const picked = scoreTypes.find((known) => known === key);
        if (picked !== undefined && picked !== shown) onTypeChange(picked);
      }}
    >
      <TabList aria-label={_(scoreMessages.scoreType)}>
        {types.map((has) => (
          <Tab key={has} id={has}>
            {_(scoreTypeNames[has])}
          </Tab>
        ))}
      </TabList>
      <TabPanel id={shown}>
        <div className="flex flex-col gap-6">
          {file ? (
            <ScoreReader
              key={file.id}
              file={file}
              read={read}
              startPage={startPage}
              onStartService={(page) => onStartService({ type: shown, page })}
            />
          ) : (
            <StateView
              state="empty"
              variant="row"
              title={_(scoreMessages.notShown)}
            />
          )}
          <Files key={shown} known={known} type={shown} download={download} />
        </div>
      </TabPanel>
    </Tabs>
  );
}

type VersionScoreProps = RecordPlace &
  Readonly<{
    id: string;
    library: LibraryActions;
    /** The place of the URL. */
    place: ScorePlace;
    onTypeChange: (type: ScoreType) => void;
    onStartService: (place: ScorePlace) => void;
  }>;

/** The score of a version: the reader, the downloads and, for an editor, the upload. */
export default function VersionScore({
  id,
  library,
  place,
  onTypeChange,
  onStartService,
  ...recordPlace
}: VersionScoreProps) {
  const { _ } = useLingui();
  const { found, known, title } = useVersion(library, id);
  useRecordOpened(library.recentVersions, id, found.details !== null);
  const link = useRecordLink();
  const upload = useScoreUpload(library);
  const [uploads, setUploads] = useState(0);
  const { scoreFiles } = library;
  return (
    <RecordDetail
      {...recordPlace}
      {...readOnly}
      title={title}
      breadcrumbs={
        <VersionBreadcrumbs known={known} current={messages.score} />
      }
      found={found}
      loading={versionStates.loading}
      notFound={versionStates.notFound}
      record={
        known && (
          <article className="flex flex-col gap-6 p-4 sm:p-6">
            <header className="flex flex-wrap items-baseline justify-between gap-3">
              <h1 className="text-fs-3xl font-semibold wrap-anywhere">
                {known.work.title}
              </h1>
              {known.version.lyrics.length > 0 && (
                <Link
                  variant="plain"
                  href={`/versions/${id}/lyrics`}
                  routerOptions={link}
                >
                  {_(lyricsOnly)}
                </Link>
              )}
            </header>
            <Score
              // A new file keeps the ID of the one it replaces, so an upload opens the score again.
              key={uploads}
              known={known}
              type={place.type}
              startPage={place.page ?? 1}
              onStartService={onStartService}
              onTypeChange={onTypeChange}
              read={scoreFiles.read}
              download={found.isOffline ? null : scoreFiles.download}
            />
            {upload && !found.isOffline && (
              <UploadForm
                version={known.version}
                upload={upload}
                onUploaded={() => setUploads((count) => count + 1)}
              />
            )}
            {known.version.copyright === null ? null : (
              <p className="text-center text-fs-xs wrap-anywhere whitespace-pre-line text-ink-mute">
                {known.version.copyright}
              </p>
            )}
          </article>
        )
      }
    />
  );
}
