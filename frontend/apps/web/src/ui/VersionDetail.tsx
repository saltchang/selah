import { Credits } from "./Credits";
import type { LibraryActions } from "./MusicWorkList";
import { useVersion, VersionBreadcrumbs, versionStates } from "./FoundVersion";
import { useCanChangeMusicWorks } from "./queries";
import { RecordDetail, type RecordPlace } from "./RecordDetail";
import { useRecordEdit } from "./useRecordEdit";
import { VersionFields, versionEdit } from "./VersionFields";
import { VersionRecord } from "./VersionRecord";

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
  const canChange = useCanChangeMusicWorks(library.role);
  const { found, known, title } = useVersion(library, id);
  const edit = useRecordEdit(versionEdit, ({ version }, change) =>
    library.version.update(version, change),
  );
  const { details } = found;
  const scoreFiles =
    details === null ? library.offline.scoreFiles : library.scoreFiles;
  return (
    <RecordDetail
      presentation={presentation}
      onClose={() => onClose(known?.work.id ?? null)}
      title={title}
      breadcrumbs={<VersionBreadcrumbs known={known} />}
      found={found}
      loading={versionStates.loading}
      notFound={versionStates.notFound}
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
