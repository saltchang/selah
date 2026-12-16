// Based on starters/tailwind/src/Sheet.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the positions of the design system's component list and a title, with design tokens only; no snap points,
// swipe or stack animations, because they need CSS keyframes. React Aria Components slides the sheet in without
// motion when the device reduces motion.
import type { ReactElement } from "react";
import {
  Heading,
  Sheet as AriaSheet,
  SheetBackdrop,
  SheetContent,
  SheetOverlay,
  type SheetOverlayProps,
  SheetTrigger,
} from "react-aria-components";
import { tv } from "tailwind-variants";

export { SheetTrigger };

export type SheetProps = Pick<SheetOverlayProps, "isOpen" | "onOpenChange"> &
  Readonly<{
    /** The heading of the sheet, which is also its name for screen readers. */
    title: string;
    /** The content. A Button with `slot="close"` closes the sheet. */
    children: Readonly<ReactElement> | readonly Readonly<ReactElement>[];
    /**
     * - `bottom`: slides up from the bottom edge, such as the picker of a playlist on a phone.
     * - `right`: slides in from the right edge, such as the drawer of the member's menu.
     * @default 'bottom'
     */
    position?: "bottom" | "right";
  }>;

const sheet = tv({
  base: "bg-card font-sans text-ink shadow-sheet outline-0 forced-colors:border forced-colors:bg-[Canvas]",
  variants: {
    position: {
      bottom: "max-h-11/12 w-full rounded-t-xl",
      right: "h-full w-full max-w-sm",
    },
  },
});

/** A panel that slides in from an edge of the screen. Open it with a SheetTrigger, or with `isOpen` and `onOpenChange`. */
export function Sheet({
  title,
  children,
  position = "bottom",
  ...props
}: Readonly<SheetProps>) {
  return (
    <SheetOverlay {...props} position={position} className="fixed inset-0">
      <SheetBackdrop className="bg-scrim" />
      <AriaSheet className={sheet({ position })}>
        <SheetContent className="flex h-full flex-col gap-4 overflow-auto overscroll-contain p-6 outline-0">
          {position === "bottom" ? (
            <div
              aria-hidden
              className="mx-auto -mt-3 h-1 w-10 shrink-0 rounded-full bg-line"
            />
          ) : null}
          <Heading slot="title" className="text-fs-xl font-semibold">
            {title}
          </Heading>
          {children}
        </SheetContent>
      </AriaSheet>
    </SheetOverlay>
  );
}
