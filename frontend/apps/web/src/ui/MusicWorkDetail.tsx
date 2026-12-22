import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { MusicWork } from "@selah/core/domain/library";
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Banner } from "@selah/ui/Banner";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { DetailLayout } from "@selah/ui/DetailLayout";
import { StateView } from "@selah/ui/StateView";
import { useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useEffect } from "react";
import { isKind, reasonOf } from "./errors";
import { MusicWorkFields } from "./MusicWorkFields";
import type { LibraryActions } from "./MusicWorkList";
import {
  MusicWorkRecord,
  ServerVersions,
  VersionList,
} from "./MusicWorkRecord";
import {
  musicWorkQuery,
  savedMusicWorksQuery,
  useCanChangeMusicWorks,
} from "./queries";
import { useDiscardLabels, useMusicWorkEdit } from "./useMusicWorkEdit";
import { useOnline } from "./useOnline";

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
  edit: /*i18n*/ { id: "library.updateMusicWork.edit", message: "Edit" },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  back: /*i18n*/ { id: "common.back", message: "Back" },
  close: /*i18n*/ { id: "common.close", message: "Close" },
};

function LoadFailure({
  error,
  onRetry,
}: Readonly<{ error: Readonly<Error>; onRetry: () => void }>) {
  const { _ } = useLingui();
  if (isKind(error, "notFound"))
    return (
      <StateView state="error" variant="page" title={_(messages.notFound)} />
    );
  return (
    <StateView
      state="error"
      variant="page"
      title={_(reasonOf(error))}
      action={
        <Button variant="secondary" onPress={onRetry}>
          {_(messages.retry)}
        </Button>
      }
    />
  );
}

interface FoundMusicWork {
  readonly details: MusicWork | null;
  /** The copy on the device, read when the server cannot be reached. */
  readonly saved: SavedMusicWork | null;
  readonly isPending: boolean;
  readonly error: Readonly<Error> | null;
  /** False while the device has no network. */
  readonly online: boolean;
  /** True without a network and while the server cannot be reached. */
  readonly isOffline: boolean;
  readonly retry: () => void;
}

const useMusicWork = (id: string, library: LibraryActions): FoundMusicWork => {
  const online = useOnline();
  const query = useQuery(musicWorkQuery(library.get, id));
  const unreachable = isKind(query.error, "unavailable");
  const device = useQuery({
    ...savedMusicWorksQuery(library.offline.works),
    enabled: unreachable && query.data === undefined,
  });
  return {
    details: query.data ?? null,
    saved: device.data?.find(({ work }) => work.id === id) ?? null,
    isPending: query.isPending || device.isLoading,
    error:
      query.data === undefined ? (device.error ?? query.error) : query.error,
    online,
    isOffline: !online || unreachable,
    retry: () => void query.refetch(),
  };
};

/** Why the server did not send the work, above the copy that the client has. */
function ReadFailure({
  error,
  onRetry,
}: Readonly<{ error: Readonly<Error>; onRetry: () => void }>) {
  const { _ } = useLingui();
  return (
    <Banner tone="danger">
      <div className="flex flex-wrap items-center gap-3">
        {_(reasonOf(error))}
        <Button variant="secondary" onPress={onRetry}>
          {_(messages.retry)}
        </Button>
      </div>
    </Banner>
  );
}

/** The record as far as the client has it: from the server, from the device, loading or failed. */
function Found({
  found: { details, saved, isPending, error, online, retry },
  versions,
  takesFocus,
}: Readonly<{
  found: FoundMusicWork;
  versions: LibraryActions["scoreFiles"]["versions"];
  takesFocus: boolean;
}>) {
  const { _ } = useLingui();
  // Without a network, the page frame says that the device is offline.
  const failure =
    online && error !== null ? (
      <ReadFailure error={error} onRetry={retry} />
    ) : null;
  if (details !== null)
    return (
      <>
        {failure}
        <MusicWorkRecord
          work={details}
          details={details}
          takesFocus={takesFocus}
          versions={
            <ServerVersions musicWorkId={details.id} versions={versions} />
          }
        />
      </>
    );
  if (saved !== null)
    return (
      <>
        {failure}
        <MusicWorkRecord
          work={saved.work}
          details={null}
          versions={<VersionList versions={saved.versions} />}
        />
      </>
    );
  if (isPending || error === null)
    return (
      <StateView state="loading" variant="page" title={_(messages.loading)} />
    );
  return <LoadFailure error={error} onRetry={retry} />;
}

/**
 * Asks before a navigation, such as the browser's back, discards the changes. A navigation during a save waits: it
 * goes on once the changes are saved, and asks when the save failed.
 */
function ConfirmLeave({
  hasChanges,
  isSaving,
}: Readonly<{ hasChanges: boolean; isSaving: boolean }>) {
  const labels = useDiscardLabels();
  const leaving = useBlocker({
    shouldBlockFn: () => hasChanges,
    enableBeforeUnload: () => hasChanges,
    withResolver: true,
  });
  useEffect(() => {
    if (!hasChanges) leaving.proceed?.();
  }, [hasChanges, leaving]);
  return (
    <AlertDialog
      isOpen={leaving.status === "blocked" && !isSaving}
      // The dialog closes before it runs the action, and a reset before the action would keep the member here.
      onOpenChange={() => queueMicrotask(() => leaving.reset?.())}
      title={labels.discardTitle}
      actionLabel={labels.discardLabel}
      cancelLabel={labels.keepLabel}
      onAction={() => leaving.proceed?.()}
      variant="danger"
    >
      {labels.discardMessage}
    </AlertDialog>
  );
}

function EditButton({
  found: { details, isOffline },
  onEdit,
}: Readonly<{
  found: FoundMusicWork;
  onEdit: (work: MusicWork) => void;
}>) {
  const { _ } = useLingui();
  return (
    <Button
      variant="ghost"
      isDisabled={isOffline || details === null}
      onPress={() => details && onEdit(details)}
    >
      {_(messages.edit)}
    </Button>
  );
}

export type MusicWorkDetailProps = Readonly<{
  id: string;
  library: LibraryActions;
  /** `panel` when the member opened the work from the list, and `page` when they opened its URL. */
  presentation: "page" | "panel";
  onClose: () => void;
}>;

/** One work with its versions, which an editor changes in the same place. */
export default function MusicWorkDetail({
  id,
  library,
  presentation,
  onClose,
}: MusicWorkDetailProps) {
  const { _ } = useLingui();
  const canChange = useCanChangeMusicWorks(library.role);
  const found = useMusicWork(id, library);
  const edit = useMusicWorkEdit(library.update);
  const work = found.details ?? found.saved?.work;
  const title = work?.title ?? _(messages.work);

  const layout = {
    title,
    bar: {
      children: (
        <Breadcrumbs>
          <Breadcrumb id="library" href="/">
            {_(messages.library)}
          </Breadcrumb>
          <Breadcrumb id="work">{title}</Breadcrumb>
        </Breadcrumbs>
      ),
      actions: canChange && work !== undefined && (
        <EditButton found={found} onEdit={edit.start} />
      ),
    },
    edit: edit.bar,
    children:
      edit.draft === null ? (
        <Found
          found={found}
          versions={library.scoreFiles.versions}
          takesFocus={edit.edited}
        />
      ) : (
        <MusicWorkFields
          draft={edit.draft}
          isSaving={edit.isSaving}
          onChange={edit.change}
          onReload={edit.reload}
        />
      ),
  };

  return (
    <>
      {presentation === "page" ? (
        <DetailLayout
          {...layout}
          bar={{
            ...layout.bar,
            back: { label: _(messages.back), onPress: onClose },
          }}
          presentation="page"
        />
      ) : (
        <DetailLayout
          {...layout}
          presentation="panel"
          isOpen
          onOpenChange={onClose}
          closeLabel={_(messages.close)}
        />
      )}
      <ConfirmLeave hasChanges={edit.isChanged} isSaving={edit.isSaving} />
    </>
  );
}
