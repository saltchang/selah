// Based on starters/tailwind/src/Dialog.tsx and Modal.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: one component holds the overlay, the modal and the dialog with its title, with design tokens only; the
// overlay fades and the dialog scales with the duration-base token, which is 0 ms when the device reduces motion.
import type { Content } from "./content";
import {
  Dialog as AriaDialog,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
  type ModalOverlayProps,
} from "react-aria-components";

export { DialogTrigger };

export type DialogProps = Pick<
  ModalOverlayProps,
  "isOpen" | "onOpenChange" | "isDismissable"
> &
  Readonly<{
    /** The heading of the dialog, which is also its name for screen readers. */
    title: string;
    /** A short label above the title, in capital letters for Latin text. */
    eyebrow?: string;
    /**
     * The largest width: 448 px for `md` and 520 px for `lg`.
     * @default 'md'
     */
    size?: "md" | "lg";
    /**
     * `lg` for a dialog whose title is a question that starts a task, such as naming a playlist. `sm` for a dialog
     * whose content matters more than its title, such as a report.
     * @default 'md'
     */
    titleSize?: "sm" | "md" | "lg";
    /** The content. A Button with `slot="close"` closes the dialog. */
    children: Content;
    /**
     * `alertdialog` for a dialog that asks to confirm an operation; AlertDialog sets it.
     * @default 'dialog'
     */
    role?: "dialog" | "alertdialog";
  }>;

/** A centered modal dialog. Open it with a DialogTrigger, or with `isOpen` and `onOpenChange`. */
export function Dialog({
  title,
  eyebrow,
  size = "md",
  titleSize = "md",
  children,
  role,
  isDismissable = true,
  ...props
}: Readonly<DialogProps>) {
  return (
    <ModalOverlay
      {...props}
      isDismissable={isDismissable}
      className="selah-dialog-overlay"
    >
      <Modal className="selah-dialog-box" data-size={size}>
        <AriaDialog role={role} className="selah-dialog">
          <div className="selah-dialog-header">
            {eyebrow === undefined ? null : (
              <p className="selah-dialog-eyebrow">{eyebrow}</p>
            )}
            <Heading
              slot="title"
              className="selah-dialog-heading"
              data-size={titleSize}
            >
              {title}
            </Heading>
          </div>
          {children}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
