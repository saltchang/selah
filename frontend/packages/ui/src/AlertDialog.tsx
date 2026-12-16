// Based on starters/tailwind/src/AlertDialog.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the variants of the design system's component list, built on Dialog; the screen passes every label. The
// dialog takes focus when it opens, so screen readers read the question; the cancel button comes first in the tab
// order. No autoFocus on a button, which the jsx-a11y lint forbids.
import type { ModalOverlayProps } from "react-aria-components";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

export type AlertDialogProps = Pick<
  ModalOverlayProps,
  "isOpen" | "onOpenChange"
> &
  Readonly<{
    /** The question, such as "Discard the changes?". */
    title: string;
    /** What happens after the action. */
    children: string;
    /** The label of the button that confirms. */
    actionLabel: string;
    /** The label of the button that closes the dialog without the action. */
    cancelLabel: string;
    /** Runs when the member confirms. The dialog then closes. */
    onAction: () => void;
    /**
     * `danger` for an action that deletes or discards data.
     * @default 'default'
     */
    variant?: "default" | "danger";
  }>;

/** Asks the member to confirm one operation. Clicking outside does not close it; Esc and the cancel button do. */
export function AlertDialog({
  title,
  children,
  actionLabel,
  cancelLabel,
  onAction,
  variant = "default",
  ...props
}: Readonly<AlertDialogProps>) {
  return (
    <Dialog {...props} role="alertdialog" isDismissable={false} title={title}>
      <p className="text-fs-sm text-ink-soft">{children}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" slot="close">
          {cancelLabel}
        </Button>
        <Button
          variant={variant === "danger" ? "danger" : "primary"}
          slot="close"
          onPress={onAction}
        >
          {actionLabel}
        </Button>
      </div>
    </Dialog>
  );
}
