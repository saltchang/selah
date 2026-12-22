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
      <Modal className="selah-dialog-box">
        <AriaDialog role={role} className="selah-dialog">
          <Heading slot="title" className="selah-dialog-heading">
            {title}
          </Heading>
          {children}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
