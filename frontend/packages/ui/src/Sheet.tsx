// Based on starters/tailwind/src/Sheet.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the positions of the design system's component list and a title, with design tokens only; no snap points,
// swipe or stack animations. React Aria Components slides the sheet in without motion when the device reduces motion.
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

export { SheetTrigger };

export type SheetProps = Pick<SheetOverlayProps, "isOpen" | "onOpenChange"> &
  Readonly<{
    /** The heading of the sheet, which is also its name for screen readers. */
    title: string;
    /** Gives the title only to screen readers, such as in the drawer of the member's menu. `panel` always does. */
    isTitleHidden?: boolean;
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

/** A panel that slides in from an edge of the screen. Open it with a SheetTrigger, or with `isOpen` and `onOpenChange`. */
export function Sheet({
  title,
  children,
  position = "bottom",
  isTitleHidden = position === "panel",
  ...props
}: Readonly<SheetProps>) {
  return (
    <SheetOverlay
      {...props}
      position={position === "panel" ? "right" : position}
      className="selah-sheet-overlay"
    >
      <SheetBackdrop className="selah-sheet-backdrop" />
      <AriaSheet className="selah-sheet" data-variant={position}>
        <SheetContent className="selah-sheet-content">
          {position === "bottom" ? (
            <div aria-hidden className="selah-sheet-handle" />
          ) : null}
          <Heading
            slot="title"
            className={
              isTitleHidden ? "selah-visually-hidden" : "selah-sheet-heading"
            }
          >
            {title}
          </Heading>
          {children}
        </SheetContent>
      </AriaSheet>
    </SheetOverlay>
  );
}
