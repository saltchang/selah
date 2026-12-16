// Based on starters/tailwind/src/Popover.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the menu style of the design system (card background, 8 px corners, popover shadow); no arrow, entry
// animation, className or style; at least 256 px wide instead of the width of the trigger, because the lint allows no
// arbitrary value such as min-w-(--trigger-width). ComboBox and Select open their options in it.
import { Popover as AriaPopover } from "react-aria-components";
import type { Elements } from "./elements";

export type PopoverProps = Readonly<{ children: Elements }>;

export function Popover(props: Readonly<PopoverProps>) {
  return (
    <AriaPopover
      {...props}
      offset={4}
      className="min-w-64 overflow-auto rounded-md border border-line bg-card font-sans text-ink shadow-popover outline-0 forced-colors:bg-[Canvas]"
    />
  );
}
