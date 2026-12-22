import { Button } from "./Button";
import type { Content } from "./content";

export type EditBarProps = Readonly<{
  /**
   * The state of the edit, such as "3 changes not saved". Screen readers read it when it changes. A `<b>` in it, such as
   * the title of the work, has the color of the text.
   */
  status: Content;
  cancelLabel: string;
  doneLabel: string;
  onCancel: () => void;
  onDone: () => void;
  /** Disables Done, such as while a change cannot be saved. */
  isDoneDisabled?: boolean;
  /** Disables Cancel and Done while the changes are being saved. */
  isSaving?: boolean;
  /**
   * - `sticky`: stays at the bottom of the screen, with a shadow over the content below it.
   * - `inline`: the last row of a page, with the padding of a page and without a shadow.
   * @default 'sticky'
   */
  variant?: "sticky" | "inline";
}>;

// The `sticky` bar sticks to the bottom of the screen at the end of the editing screen's content, so it never covers the
// last field. shortcut: it has no padding for the safe area of a notched screen; add it when the App draws edge to edge.
export function EditBar({
  status,
  cancelLabel,
  doneLabel,
  onCancel,
  onDone,
  isDoneDisabled = false,
  isSaving = false,
  variant = "sticky",
}: EditBarProps) {
  return (
    <div className="selah-edit-bar" data-variant={variant}>
      <span className="selah-edit-bar-dot" />
      <output className="selah-edit-bar-status">{status}</output>
      <Button variant="ghost" onPress={onCancel} isDisabled={isSaving}>
        {cancelLabel}
      </Button>
      <Button onPress={onDone} isDisabled={isDoneDisabled || isSaving}>
        {doneLabel}
      </Button>
    </div>
  );
}
