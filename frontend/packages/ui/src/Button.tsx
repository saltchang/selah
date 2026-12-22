// Based on starters/tailwind/src/Button.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the variants and sizes of the design system's component list, with design tokens only; no pending state,
// className or style.
import type { ReactElement } from "react";
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from "react-aria-components";

export type ButtonProps = Omit<
  AriaButtonProps,
  "isPending" | "className" | "style" | "children"
> &
  Readonly<{
    children: string | Readonly<ReactElement>;
    /**
     * - `primary`, `secondary`, `ghost` and `danger`: a text button, with an optional Icon before the text.
     * - `icon`: a round button with only an Icon. Give it `aria-label`.
     * - `floating`: a primary button with a shadow, for a button that floats over the screen.
     * - `chip`: a small button among filters and formats; a transparent area makes its hit target 44 px high.
     * @default 'primary'
     */
    variant?:
      | "primary"
      | "secondary"
      | "ghost"
      | "danger"
      | "icon"
      | "floating"
      | "chip";
  }>;

export function Button({
  variant = "primary",
  ...props
}: Readonly<ButtonProps>) {
  return (
    <AriaButton {...props} className="selah-button" data-variant={variant} />
  );
}
