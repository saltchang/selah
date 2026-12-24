import { useLingui } from "@lingui/react";
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { DetailLayout, type DetailEdit } from "@selah/ui/DetailLayout";
import { StateView } from "@selah/ui/StateView";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState, type ReactElement } from "react";
import { isKind, reasonOf, type Message } from "./errors";
import type { Deletion } from "./useDeletion";
import type { FoundRecord } from "./useRecord";
import { useDiscardLabels } from "./useRecordEdit";

const messages = {
  edit: /*i18n*/ { id: "library.updateMusicWork.edit", message: "Edit" },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  back: /*i18n*/ { id: "common.back", message: "Back" },
  delete: /*i18n*/ { id: "library.delete.action", message: "Delete" },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  close: /*i18n*/ { id: "common.close", message: "Close" },
};

type Found = Omit<FoundRecord<unknown, unknown>, "details" | "saved">;

/** What the screen shows while it has no record: that the record loads, does not exist or could not load. */
export function NoRecord({
  found: { error, isPending, retry },
  loading,
  notFound,
}: Readonly<{ found: Found; loading: Message; notFound: Message }>) {
  const { _ } = useLingui();
  if (isPending || error === null)
    return <StateView state="loading" variant="page" title={_(loading)} />;
  if (isKind(error, "notFound"))
    return <StateView state="error" variant="page" title={_(notFound)} />;
  return (
    <StateView
      state="error"
      variant="page"
      title={_(reasonOf(error))}
      action={
        <Button variant="secondary" onPress={retry}>
          {_(messages.retry)}
        </Button>
      }
    />
  );
}

/** Why the server did not send the record, above the copy that the client has. */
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

/**
 * Asks before a navigation, such as the browser's back, discards the changes. A navigation during a save waits: it
 * goes on once the changes are saved, and asks when the save failed.
 */
export function ConfirmLeave({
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

/** Where a record opens, and how the member leaves it. */
export type RecordPlace = Readonly<{
  /** `panel` when the member opened the record from the list, and `page` when they opened its URL. */
  presentation: "page" | "panel";
  onClose: () => void;
}>;

export type RecordDetailProps = RecordPlace &
  Readonly<{
    title: string;
    breadcrumbs: Readonly<ReactElement>;
    found: Found;
    loading: Message;
    notFound: Message;
    /** The record as far as the client has it, or null while it has none. */
    record: Readonly<ReactElement> | null;
    /** Whether the member may change the record. */
    canChange: boolean;
    /** Null while the client has only the copy on the device. */
    onEdit: (() => void) | null;
    edit: Readonly<{
      bar: DetailEdit | undefined;
      isChanged: boolean;
      isSaving: boolean;
    }>;
    /** The form in place of the record while the member edits. */
    form: Readonly<ReactElement> | null;
    /** Null when the member may not delete the record. */
    deletion: Deletion | null;
  }>;

/** The button that deletes a record once the member confirms it. */
function DeleteButton({
  deletion: { question, consequence, isDeleting, onDelete },
  isDisabled,
}: Readonly<{ deletion: Deletion; isDisabled: boolean }>) {
  const { _ } = useLingui();
  const [isAsking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        isDisabled={isDisabled || isDeleting}
        onPress={() => setAsking(true)}
      >
        {_(messages.delete)}
      </Button>
      <AlertDialog
        isOpen={isAsking}
        onOpenChange={setAsking}
        title={question}
        actionLabel={_(messages.delete)}
        cancelLabel={_(messages.cancel)}
        onAction={onDelete}
        variant="danger"
      >
        {consequence}
      </AlertDialog>
    </>
  );
}

/** The buttons that change the record. They are off while `onEdit` is null. */
function RecordActions({
  canChange,
  onEdit,
  deletion,
}: Pick<RecordDetailProps, "canChange" | "onEdit" | "deletion">) {
  const { _ } = useLingui();
  return (
    <>
      {deletion && (
        <DeleteButton deletion={deletion} isDisabled={onEdit === null} />
      )}
      {canChange && (
        <Button
          variant="ghost"
          isDisabled={onEdit === null}
          onPress={() => onEdit?.()}
        >
          {_(messages.edit)}
        </Button>
      )}
    </>
  );
}

/** Why the client could not read the record again, or delete it. */
function RecordFailures({
  found,
  deletion,
}: Pick<RecordDetailProps, "found" | "deletion">) {
  const { _ } = useLingui();
  return (
    <>
      {/* Without a network, the page frame says that the device is offline. */}
      {found.online && found.error !== null ? (
        <ReadFailure error={found.error} onRetry={found.retry} />
      ) : null}
      {deletion?.failure ? (
        <div className="px-6 pt-6">
          <Banner tone="danger">{_(deletion.failure)}</Banner>
        </div>
      ) : null}
    </>
  );
}

/** What a screen that only shows a record passes for its edit. */
export const readOnly = {
  canChange: false,
  onEdit: null,
  edit: { bar: undefined, isChanged: false, isSaving: false },
  form: null,
  deletion: null,
} as const satisfies Partial<RecordDetailProps>;

/** The screen of one record, which an editor changes in the same place. */
export function RecordDetail({
  title,
  breadcrumbs,
  found,
  loading,
  notFound,
  record,
  canChange,
  onEdit,
  edit,
  form,
  deletion,
  presentation,
  onClose,
}: RecordDetailProps) {
  const { _ } = useLingui();
  const shown =
    record === null ? (
      <NoRecord found={found} loading={loading} notFound={notFound} />
    ) : (
      <>
        <RecordFailures found={found} deletion={deletion} />
        {record}
      </>
    );
  const layout = {
    title,
    bar: {
      children: breadcrumbs,
      actions: record !== null && (
        <RecordActions
          canChange={canChange}
          onEdit={found.isOffline ? null : onEdit}
          deletion={deletion}
        />
      ),
    },
    edit: edit.bar,
    children: form ?? shown,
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
