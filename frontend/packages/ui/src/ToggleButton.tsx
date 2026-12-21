// Based on starters/tailwind/src/ToggleButton.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a round 44 px button, and a filled background when it is on; no className or style.
import type { ReactElement } from "react";
import {
  ToggleButton as AriaToggleButton,
  type ToggleButtonProps as AriaToggleButtonProps,
} from "react-aria-components";

export type ToggleButtonProps = Omit<
  AriaToggleButtonProps,
  "className" | "style" | "children"
> &
  Readonly<{
    /** Text, an Icon, or both. Give an Icon without text `aria-label`. */
    children: string | Readonly<ReactElement>;
  }>;

export function ToggleButton(props: Readonly<ToggleButtonProps>) {
  return <AriaToggleButton {...props} className="selah-toggle-button" />;
}
