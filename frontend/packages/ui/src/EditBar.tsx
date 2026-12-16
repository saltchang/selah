import { Button } from "./Button";

export type EditBarProps = Readonly<{
  /** The state of the edit, such as "3 changes not saved". Screen readers read it when it changes. */
  status: string;
  cancelLabel: string;
  doneLabel: string;
  onCancel: () => void;
  onDone: () => void;
  /** Disables Done, such as while the changes are being saved. */
  isDoneDisabled?: boolean;
}>;

// The bar sticks to the bottom of the screen at the end of the editing screen's content, so it never covers the last
// field. shortcut: it has no padding for the safe area of a notched screen; add it when the App draws edge to edge.
export function EditBar({
  status,
  cancelLabel,
  doneLabel,
  onCancel,
  onDone,
  isDoneDisabled = false,
}: EditBarProps) {
  return (
    <div className="sticky bottom-0 flex min-h-16 items-center gap-2 border-t border-line bg-paper px-4 py-2 font-sans shadow-sheet">
      <output className="flex-1 text-fs-xs text-ink-mute">{status}</output>
      <Button variant="ghost" onPress={onCancel}>
        {cancelLabel}
      </Button>
      <Button onPress={onDone} isDisabled={isDoneDisabled}>
        {doneLabel}
      </Button>
    </div>
  );
}
