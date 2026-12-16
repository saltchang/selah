// Based on starters/tailwind/src/Dialog.tsx and Modal.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: one component holds the overlay, the modal and the dialog with its title, with design tokens only; the
// overlay fades and the dialog scales with the duration-base token, which is 0 ms when the device reduces motion.
import type { ReactElement } from "react";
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
    children: Readonly<ReactElement> | readonly Readonly<ReactElement>[];
    /**
     * `alertdialog` for a dialog that asks to confirm an operation; AlertDialog sets it.
     * @default 'dialog'
     */
    role?: "dialog" | "alertdialog";
  }>;

const motion =
  "transition duration-base ease-out entering:opacity-0 exiting:opacity-0";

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
      className={`fixed inset-0 flex items-center justify-center bg-scrim p-4 ${motion}`}
    >
      <Modal
        className={`max-h-full w-full max-w-md overflow-auto overscroll-contain rounded-lg bg-card font-sans text-ink shadow-dialog entering:scale-95 exiting:scale-95 forced-colors:border forced-colors:bg-[Canvas] ${motion}`}
      >
        <AriaDialog role={role} className="flex flex-col gap-4 p-6 outline-0">
          <Heading slot="title" className="text-fs-xl font-semibold">
            {title}
          </Heading>
          {children}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
