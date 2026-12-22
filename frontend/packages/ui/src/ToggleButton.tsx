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
    /**
     * - `outlined`: a round button with a border, filled when it is on.
     * - `plain`: an Icon without a border, such as in a row of a list. The Icon is filled when it is on.
     * - `square`: an `outlined` button with a thin border and square corners, such as those of service mode.
     * @default 'outlined'
     */
    variant?: "outlined" | "plain" | "square";
  }>;

export function ToggleButton({
  variant = "outlined",
  ...props
}: Readonly<ToggleButtonProps>) {
  return (
    <AriaToggleButton
      {...props}
      className="selah-toggle-button"
      data-variant={variant}
    />
  );
}
