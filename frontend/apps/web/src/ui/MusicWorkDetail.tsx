import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { MusicWork, MusicWorkSummary } from "@selah/core/domain/library";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { useQuery } from "@tanstack/react-query";
import { Credits } from "./Credits";
import { MusicWorkFields, musicWorkEdit } from "./MusicWorkFields";
import type { LibraryActions } from "./MusicWorkList";
import { MusicWorkRecord } from "./MusicWorkRecord";
import { NewVersionForm, newVersionTitle, useNewVersion } from "./NewVersion";
import {
  musicWorkKey,
  musicWorkQuery,
  musicWorksKey,
  peopleCreditsKey,
  recentVersionsKey,
  searchKey,
  useCanChangeMusicWorks,
  useCanDeleteMusicWorks,
  versionRecordsKey,
  versionsKey,
  workLinksKey,
} from "./queries";
import { RelatedWorks } from "./RelatedWorks";
import { RecordDetail, type RecordPlace } from "./RecordDetail";
import { deletionQuestion, useDeletion, type Deletion } from "./useDeletion";
import { useRecord } from "./useRecord";
import { useRecordEdit } from "./useRecordEdit";
import { ScriptureReferences } from "./ScriptureReferences";
import { Themes } from "./Themes";
import { ServerVersions, VersionList } from "./VersionList";

const messages = {
  library: /*i18n*/ { id: "library.title", message: "Library" },
  work: /*i18n*/ { id: "library.musicWork.name", message: "Music work" },
  loading: /*i18n*/ {
    id: "library.musicWorks.loading",
    message: "Loading music works…",
  },
  notFound: /*i18n*/ {
    id: "library.musicWork.notFound",
    message: "selah cannot find this music work.",
  },
  consequence: /*i18n*/ {
    id: "library.deleteMusicWork.consequence",
    message:
      "{count, plural, one {The work's version, its lyrics and its scores are deleted with it.} other {The work's # versions, their lyrics and their scores are deleted with it.}} You cannot undo this.",
  },
};

export type MusicWorkDetailProps = RecordPlace &
  Readonly<{ id: string; library: LibraryActions }>;

function Versions({
  id,
  library,
  found,
  canChange,
  onAdd,
}: Readonly<{
  id: string;
  library: LibraryActions;
  found: Readonly<{
    details: MusicWork | null;
    /** The copy on the device. */
    saved: SavedMusicWork | null;
    isOffline: boolean;
  }>;
  canChange: boolean;
  onAdd: () => void;
}>) {
  const { _ } = useLingui();
  const { details, saved, isOffline } = found;
  return (
    <>
      {details !== null || saved === null ? (
        <ServerVersions
          musicWorkId={id}
          versions={library.scoreFiles.versions}
        />
      ) : (
        <VersionList versions={saved.versions} />
      )}
      {canChange && details !== null && !isOffline && (
        <Button variant="dashed" onPress={onAdd}>
          {_(newVersionTitle)}
        </Button>
      )}
    </>
  );
}

function WorkLinks({
  library,
  ...work
}: Readonly<{ workId: string; library: LibraryActions; canChange: boolean }>) {
  const section = { ...work, links: library.links };
  return (
    <>
      <Themes {...section} />
      <ScriptureReferences {...section} />
      <RelatedWorks {...section} search={library.search} />
    </>
  );
}

/** The deletion of the work, or null when the member may not delete it or only the copy on the device is at hand. */
const useWorkDeletion = (
  library: LibraryActions,
  work: MusicWorkSummary | null,
  id: string,
  onClose: () => void,
): Deletion | null => {
  const { _ } = useLingui();
  const canDelete = useCanDeleteMusicWorks(library.role);
  const deletion = useDeletion({
    remove: () => library.remove(id),
    onClose,
    forget: [
      musicWorkKey(id),
      [...versionsKey, "server", id],
      versionRecordsKey,
    ],
    refresh: [
      musicWorksKey,
      searchKey,
      workLinksKey,
      peopleCreditsKey,
      recentVersionsKey,
    ],
  });
  if (!canDelete || work === null) return null;
  const { title, versionCount } = work;
  return {
    ...deletion,
    question: _({ ...deletionQuestion, values: { title } }),
    consequence: _({
      ...messages.consequence,
      values: { count: versionCount },
    }),
  };
};

/** The forms that take the place of the record: the edit of the work, or a new version. */
const useWorkForms = (library: LibraryActions, id: string) => {
  const edit = useRecordEdit(musicWorkEdit, library.update);
  const adding = useNewVersion(id, library.version.create);
  const forms = { edit, adding };
  if (adding.draft)
    return {
      ...forms,
      bar: adding,
      form: (
        <NewVersionForm
          draft={adding.draft}
          isSaving={adding.isSaving}
          onChange={adding.change}
        />
      ),
    };
  return {
    ...forms,
    bar: edit,
    form: edit.draft && (
      <MusicWorkFields
        draft={edit.draft}
        isSaving={edit.isSaving}
        onChange={edit.change}
        onReload={edit.reload}
      />
    ),
  };
};

function WorkBreadcrumbs({ title }: Readonly<{ title: string }>) {
  const { _ } = useLingui();
  return (
    <Breadcrumbs>
      <Breadcrumb id="library" href="/search">
        {_(messages.library)}
      </Breadcrumb>
      <Breadcrumb id="work">{title}</Breadcrumb>
    </Breadcrumbs>
  );
}

/** One work with its versions, which an editor changes in the same place. */
export default function MusicWorkDetail({
  id,
  library,
  ...place
}: MusicWorkDetailProps) {
  const { _ } = useLingui();
  const canChange = useCanChangeMusicWorks(library.role);
  const found = useRecord(
    useQuery(musicWorkQuery(library.get, id)),
    library.offline.works,
    (works) => works.find(({ work }) => work.id === id),
  );
  const { edit, adding, bar, form } = useWorkForms(library, id);
  const { details, saved } = found;
  const work = details ?? saved?.work;
  const deletion = useWorkDeletion(library, details, id, place.onClose);
  const canChangeNow = canChange && !found.isOffline;
  const title = work?.title ?? _(messages.work);
  return (
    <RecordDetail
      {...place}
      title={title}
      breadcrumbs={<WorkBreadcrumbs title={title} />}
      found={found}
      loading={messages.loading}
      notFound={messages.notFound}
      record={
        work === undefined ? null : (
          <MusicWorkRecord
            work={work}
            details={details}
            takesFocus={edit.edited || adding.edited}
            credits={
              <Credits
                key={id}
                target={{ kind: "musicWork", id }}
                people={library.people}
                canChange={canChange}
              />
            }
            versions={
              <Versions
                id={id}
                library={library}
                found={found}
                canChange={canChange}
                onAdd={adding.start}
              />
            }
            links={
              <WorkLinks
                workId={id}
                library={library}
                canChange={canChangeNow}
              />
            }
          />
        )
      }
      canChange={canChange}
      deletion={deletion}
      onEdit={details && (() => edit.start(details))}
      edit={bar}
      form={form}
    />
  );
}
