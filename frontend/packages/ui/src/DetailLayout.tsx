import { X } from "lucide-react";
import { useState } from "react";
import { AlertDialog } from "./AlertDialog";
import { Button } from "./Button";
import type { Content } from "./content";
import { EditBar, type EditBarProps } from "./EditBar";
import { Icon } from "./Icon";
import { PageBar, type PageBarProps } from "./PageBar";
import { Sheet } from "./Sheet";

/** The edit state of the record. The screen owns it and passes it while the member edits. */
export type DetailEdit = Omit<EditBarProps, "onCancel"> &
  Readonly<{
    /** Whether the member changed a field. Without a change, cancel and close leave the edit at once. */
    hasChanges: boolean;
    /** Leaves the edit without saving. */
    onDiscard: () => void;
    /** The question that confirms discarding the changes, such as "Discard the changes?". */
    discardTitle: string;
    /** What happens after discarding. */
    discardMessage: string;
    /** The label of the button that discards the changes. */
    discardLabel: string;
    /** The label of the button that keeps editing. */
    keepLabel: string;
  }>;

type Common = Readonly<{
  /** The name of the record, such as the work's title. The side panel takes it as its name for screen readers. */
  title: string;
  /** The PageBar at the top. While the member edits, the bar hides its actions; EditBar holds cancel and done. */
  bar: PageBarProps;
  /** The record. */
  children: Content;
  /** Pass it while the member edits. */
  edit?: DetailEdit;
}>;

type Panel = Readonly<{
  /** `panel`: opened from a list at 640 px or wider. The panel fills the screen below 640 px. */
  presentation: "panel";
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The label of the button that closes the panel. */
  closeLabel: string;
}>;

type Page = Readonly<{
  /** `page`: opened from its URL. */
  presentation: "page";
}>;

export type DetailLayoutProps = Common & (Page | Panel);

type EditingProps = Readonly<{
  edit: DetailEdit;
  isAsking: boolean;
  onCancel: () => void;
  onKeep: () => void;
  onDiscard: () => void;
}>;

function Editing({
  edit,
  isAsking,
  onCancel,
  onKeep,
  onDiscard,
}: EditingProps) {
  return (
    <>
      <EditBar {...edit} onCancel={onCancel} />
      <AlertDialog
        isOpen={isAsking}
        onOpenChange={(isOpen) => (isOpen ? undefined : onKeep())}
        title={edit.discardTitle}
        actionLabel={edit.discardLabel}
        cancelLabel={edit.keepLabel}
        onAction={onDiscard}
        variant="danger"
      >
        {edit.discardMessage}
      </AlertDialog>
    </>
  );
}

/**
 * The layout of one record, such as a work or a version: a side panel or a full page. Cancel in EditBar and closing
 * the panel ask the member to confirm before they discard changes. The screen confirms before it goes back.
 */
export function DetailLayout(props: DetailLayoutProps) {
  const { title, bar, children, edit } = props;
  const [pendingLeave, setPendingLeave] = useState<"cancel" | "close" | null>(
    null,
  );
  const panel = props.presentation === "panel" ? props : undefined;
  const close = () => panel?.onOpenChange(false);
  const leave = (then: "cancel" | "close") => {
    // The changes on their way to the server cannot be discarded.
    if (edit?.isSaving === true) return;
    if (edit?.hasChanges === true) {
      setPendingLeave(then);
      return;
    }
    edit?.onDiscard();
    if (then === "close") close();
  };
  const discard = () => {
    edit?.onDiscard();
    if (pendingLeave === "close") close();
  };

  const closeButton =
    panel === undefined ? null : (
      <Button
        variant="icon"
        aria-label={panel.closeLabel}
        isDisabled={edit?.isSaving === true}
        onPress={() => leave("close")}
      >
        <Icon icon={X} />
      </Button>
    );
  const body = (
    <>
      <PageBar
        {...bar}
        actions={
          <>
            {edit === undefined ? bar.actions : null}
            {closeButton}
          </>
        }
      />
      {panel === undefined ? (
        <div className="selah-detail-layout-page">
          <div className="selah-detail-layout-frame">{children}</div>
        </div>
      ) : (
        <div className="selah-detail-layout-panel">{children}</div>
      )}
      {edit === undefined ? null : (
        <Editing
          edit={edit}
          isAsking={pendingLeave !== null}
          onCancel={() => leave("cancel")}
          onKeep={() => setPendingLeave(null)}
          onDiscard={discard}
        />
      )}
    </>
  );

  return panel === undefined ? (
    <div className="selah-detail-layout">{body}</div>
  ) : (
    <Sheet
      title={title}
      position="panel"
      isOpen={panel.isOpen}
      onOpenChange={(isOpen) =>
        isOpen ? panel.onOpenChange(true) : leave("close")
      }
    >
      {body}
    </Sheet>
  );
}
