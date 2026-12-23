import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { useQuery } from "@tanstack/react-query";
import { Credits } from "./Credits";
import { MusicWorkFields, musicWorkEdit } from "./MusicWorkFields";
import type { LibraryActions } from "./MusicWorkList";
import { MusicWorkRecord } from "./MusicWorkRecord";
import { musicWorkQuery, useCanChangeMusicWorks } from "./queries";
import { RelatedWorks } from "./RelatedWorks";
import { RecordDetail, type RecordPlace } from "./RecordDetail";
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
};

export type MusicWorkDetailProps = RecordPlace &
  Readonly<{ id: string; library: LibraryActions }>;

function Versions({
  id,
  library,
  saved,
}: Readonly<{
  id: string;
  library: LibraryActions;
  /** The copy on the device, or null when the server sent the work. */
  saved: SavedMusicWork | null;
}>) {
  return saved === null ? (
    <ServerVersions musicWorkId={id} versions={library.scoreFiles.versions} />
  ) : (
    <VersionList versions={saved.versions} />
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
  const edit = useRecordEdit(musicWorkEdit, library.update);
  const { details, saved } = found;
  const work = details ?? saved?.work;
  const title = work?.title ?? _(messages.work);
  return (
    <RecordDetail
      {...place}
      title={title}
      breadcrumbs={
        <Breadcrumbs>
          <Breadcrumb id="library" href="/">
            {_(messages.library)}
          </Breadcrumb>
          <Breadcrumb id="work">{title}</Breadcrumb>
        </Breadcrumbs>
      }
      found={found}
      loading={messages.loading}
      notFound={messages.notFound}
      record={
        work === undefined ? null : (
          <MusicWorkRecord
            work={work}
            details={details}
            takesFocus={edit.edited}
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
                saved={details === null ? saved : null}
              />
            }
            links={
              <WorkLinks
                workId={id}
                library={library}
                canChange={canChange && !found.isOffline}
              />
            }
          />
        )
      }
      canChange={canChange}
      onEdit={details && (() => edit.start(details))}
      edit={edit}
      form={
        edit.draft && (
          <MusicWorkFields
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
