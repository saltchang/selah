import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { VersionOfWork } from "@selah/core/domain/version";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { useQuery } from "@tanstack/react-query";
import { Credits } from "./Credits";
import type { LibraryActions } from "./MusicWorkList";
import { useCanChangeMusicWorks, versionQuery } from "./queries";
import { RecordDetail, type RecordPlace } from "./RecordDetail";
import { useRecordLink } from "./recordLink";
import { versionName } from "./ScoreFiles";
import { useRecord } from "./useRecord";
import { useRecordEdit } from "./useRecordEdit";
import { VersionFields, versionEdit } from "./VersionFields";
import { VersionRecord } from "./VersionRecord";

const messages = {
  library: /*i18n*/ { id: "library.title", message: "Library" },
  version: /*i18n*/ { id: "library.version.name", message: "Version" },
  title: /*i18n*/ {
    id: "library.version.title",
    message: "{title}, catalog number {number}",
  },
  loading: /*i18n*/ {
    id: "library.version.loading",
    message: "Loading the version…",
  },
  notFound: /*i18n*/ {
    id: "library.version.notFound",
    message: "selah cannot find this version.",
  },
};

const versionIn = (
  works: readonly SavedMusicWork[],
  id: string,
): VersionOfWork | undefined =>
  works
    .flatMap(({ work, versions }) =>
      versions
        .filter((version) => version.id === id)
        .map((version) => ({ work, version })),
    )
    .at(0);

function VersionBreadcrumbs({
  known,
}: Readonly<{ known: VersionOfWork | null }>) {
  const { _ } = useLingui();
  const link = useRecordLink();
  return (
    <Breadcrumbs>
      <Breadcrumb id="library" href="/">
        {_(messages.library)}
      </Breadcrumb>
      {known ? (
        <Breadcrumb
          id="work"
          href={`/works/${known.work.id}`}
          routerOptions={link}
        >
          {known.work.title}
        </Breadcrumb>
      ) : null}
      <Breadcrumb id="version">
        {_(
          known
            ? {
                ...versionName,
                values: { number: known.version.catalogNumber },
              }
            : messages.version,
        )}
      </Breadcrumb>
    </Breadcrumbs>
  );
}

export type VersionDetailProps = Pick<RecordPlace, "presentation"> &
  Readonly<{
    id: string;
    library: LibraryActions;
    /** Gives the version's work, or null while the client does not know it. */
    onClose: (musicWorkId: string | null) => void;
  }>;

/** One version, which an editor changes in the same place. */
export default function VersionDetail({
  id,
  library,
  presentation,
  onClose,
}: VersionDetailProps) {
  const { _ } = useLingui();
  const canChange = useCanChangeMusicWorks(library.role);
  const found = useRecord(
    useQuery(versionQuery(library.version.get, id)),
    library.offline.works,
    (works) => versionIn(works, id),
  );
  const edit = useRecordEdit(versionEdit, ({ version }, change) =>
    library.version.update(version, change),
  );
  const { details, saved } = found;
  const known = details ?? saved;
  const title = known
    ? {
        ...messages.title,
        values: {
          title: known.work.title,
          number: known.version.catalogNumber,
        },
      }
    : messages.version;
  const scoreFiles =
    details === null ? library.offline.scoreFiles : library.scoreFiles;
  return (
    <RecordDetail
      presentation={presentation}
      onClose={() => onClose(known?.work.id ?? null)}
      title={_(title)}
      breadcrumbs={<VersionBreadcrumbs known={known} />}
      found={found}
      loading={messages.loading}
      notFound={messages.notFound}
      record={
        known && (
          <VersionRecord
            found={known}
            credits={
              details && (
                <Credits
                  key={id}
                  target={{ kind: "version", id }}
                  people={library.people}
                  canChange={canChange}
                />
              )
            }
            read={scoreFiles.read}
            takesFocus={edit.edited}
          />
        )
      }
      canChange={canChange}
      onEdit={details && (() => edit.start(details))}
      edit={edit}
      form={
        edit.draft && (
          <VersionFields
            draft={edit.draft}
            isSaving={edit.isSaving}
            onChange={edit.change}
            onReload={edit.reload}
          />
        )
      }
    />
  );
}
