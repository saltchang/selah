// Based on starters/tailwind/src/Sheet.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the positions of the design system's component list and a title, with design tokens only; no snap points,
// swipe or stack animations, because they need CSS keyframes. React Aria Components slides the sheet in without
// motion when the device reduces motion.
import type { Content } from "./content";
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
    children: Content;
    /**
     * - `bottom`: slides up from the bottom edge, such as the picker of a playlist on a phone.
     * - `right`: slides in from the right edge, such as the drawer of the member's menu.
     * - `panel`: the side panel of DetailLayout. It slides in from the right edge and fills the screen below 640 px.
     *   Its title is only for screen readers, and the children lay out the whole panel without padding.
     * @default 'bottom'
     */
    position?: "bottom" | "right" | "panel";
  }>;

const sheet = tv({
  slots: {
    root: "font-sans text-ink shadow-sheet outline-0 forced-colors:border forced-colors:bg-[Canvas]",
    content: "flex h-full flex-col overflow-auto overscroll-contain outline-0",
    heading: "text-fs-xl font-semibold",
  },
  variants: {
    position: {
      bottom: {
        root: "max-h-11/12 w-full rounded-t-xl bg-card",
        content: "gap-4 p-6",
      },
      right: { root: "h-full w-full max-w-sm bg-card", content: "gap-4 p-6" },
      panel: {
        root: "h-full w-full bg-paper sm:w-4/5 sm:max-w-140 xl:w-135",
        heading: "sr-only",
      },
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
  const { root, content, heading } = sheet({ position });
  return (
    <SheetOverlay
      {...props}
      position={position === "panel" ? "right" : position}
      className="fixed inset-0"
    >
      <SheetBackdrop className="bg-scrim" />
      <AriaSheet className={root()}>
        <SheetContent className={content()}>
          {position === "bottom" ? (
            <div
              aria-hidden
              className="mx-auto -mt-3 h-1 w-10 shrink-0 rounded-full bg-line"
            />
          ) : null}
          <Heading slot="title" className={heading()}>
            {title}
          </Heading>
          {children}
        </SheetContent>
      </AriaSheet>
    </SheetOverlay>
  );
}
