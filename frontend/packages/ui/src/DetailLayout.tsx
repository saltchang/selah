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

// EditBar, and the dialog that asks before the member discards changes.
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
  // What the member asked for when the discard dialog opened.
  const [asking, setAsking] = useState<"cancel" | "close" | null>(null);
  const close = () => {
    if (props.presentation === "panel") props.onOpenChange(false);
  };
  const leave = (then: "cancel" | "close") => {
    if (edit?.hasChanges === true) {
      setAsking(then);
      return;
    }
    edit?.onDiscard();
    if (then === "close") close();
  };
  const discard = () => {
    edit?.onDiscard();
    if (asking === "close") close();
  };

  const closeButton =
    props.presentation === "panel" ? (
      <Button
        variant="icon"
        aria-label={props.closeLabel}
        onPress={() => leave("close")}
      >
        <Icon icon={X} />
      </Button>
    ) : null;
  const body = (
    <>
      <PageBar
        {...bar}
        actions={[
          edit === undefined ? (bar.actions ?? null) : null,
          closeButton,
        ].flat()}
      />
      {props.presentation === "panel" ? (
        <div className="flex-1">{children}</div>
      ) : (
        <div className="mx-auto w-full max-w-230 flex-1 md:p-6">
          <div className="md:rounded-sm md:border md:border-line">
            {children}
          </div>
        </div>
      )}
      {edit === undefined ? null : (
        <Editing
          edit={edit}
          isAsking={asking !== null}
          onCancel={() => leave("cancel")}
          onKeep={() => setAsking(null)}
          onDiscard={discard}
        />
      )}
    </>
  );

  return props.presentation === "panel" ? (
    <Sheet
      title={title}
      position="panel"
      isOpen={props.isOpen}
      onOpenChange={(isOpen) =>
        isOpen ? props.onOpenChange(true) : leave("close")
      }
    >
      {body}
    </Sheet>
  ) : (
    <div className="flex min-h-dvh flex-col bg-paper font-sans text-ink">
      {body}
    </div>
  );
}
