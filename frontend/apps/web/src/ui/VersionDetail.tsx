import { useLingui } from "@lingui/react";
import type { VersionDetails } from "@selah/core/domain/version";
import { Credits } from "./Credits";
import type { LibraryActions } from "./MusicWorkList";
import { useVersion, VersionBreadcrumbs, versionStates } from "./FoundVersion";
import {
  musicWorkKey,
  musicWorksKey,
  peopleCreditsKey,
  recentVersionsKey,
  searchKey,
  useCanChangeMusicWorks,
  useCanDeleteMusicWorks,
  versionKey,
  versionRecordsKey,
  versionsKey,
} from "./queries";
import { useRecordOpened } from "./RecentVersions";
import { RecordDetail, type RecordPlace } from "./RecordDetail";
import { deletionQuestion, useDeletion, type Deletion } from "./useDeletion";
import { useRecordEdit } from "./useRecordEdit";
import { VersionFields, versionEdit } from "./VersionFields";
import { VersionRecord } from "./VersionRecord";

const messages = {
  consequence: /*i18n*/ {
    id: "library.deleteVersion.consequence",
    message:
      "The lyrics and scores of the version are deleted with it. You cannot undo this.",
  },
  onlyVersion: /*i18n*/ {
    id: "library.deleteVersion.onlyVersion",
    message: "This is the work's only version, so selah cannot delete it.",
  },
};

export type VersionDetailProps = Pick<RecordPlace, "presentation"> &
  Readonly<{
    id: string;
    library: LibraryActions;
    /** Gives the version's work, or null while the client does not know it. */
    onClose: (musicWorkId: string | null) => void;
  }>;

/** The deletion of the version, or null when the member may not delete it or the work has no other version. */
const useVersionDeletion = (
  library: LibraryActions,
  id: string,
  {
    details,
    title,
  }: Readonly<{ details: VersionDetails | null; title: string }>,
  onClose: () => void,
): Deletion | null => {
  const { _ } = useLingui();
  const canDelete = useCanDeleteMusicWorks(library.role);
  const deletion = useDeletion({
    remove: () => library.version.remove(id),
    onClose,
    forget: [versionKey(id)],
    // The other versions show the version count of the work.
    refresh: [
      musicWorkKey(details?.work.id ?? ""),
      versionsKey,
      versionRecordsKey,
      musicWorksKey,
      searchKey,
      peopleCreditsKey,
      recentVersionsKey,
    ],
    failures: { alreadyExists: messages.onlyVersion },
  });
  if (!canDelete || details === null || details.work.versionCount < 2)
    return null;
  return {
    ...deletion,
    question: _({ ...deletionQuestion, values: { title } }),
    consequence: _(messages.consequence),
  };
};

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
  useRecordOpened(library.recentVersions, id, details !== null);
  const close = () => onClose(known?.work.id ?? null);
  const deletion = useVersionDeletion(library, id, { details, title }, close);
  return (
    <RecordDetail
      presentation={presentation}
      onClose={close}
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
            canUpload={canChange && !found.isOffline}
            takesFocus={edit.edited}
          />
        )
      }
      canChange={canChange}
      deletion={deletion}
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
