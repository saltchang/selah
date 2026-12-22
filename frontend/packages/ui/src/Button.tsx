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
     * - `danger-text`: a `danger` button without a border, for a danger that is not the main action of the screen.
     * - `icon`: a round button with only an Icon. Give it, and each other variant with only an Icon, `aria-label`.
     * - `icon-square`: an `icon` button with a thin border and square corners, such as those of service mode.
     * - `floating`: a primary button with a shadow, for a button that floats over the screen.
     * - `floating-card`: a `floating` button on the color of a card.
     * - `floating-icon`: a round `floating` button with only an Icon.
     * - `chip`: a small button among filters and formats; a transparent area makes its hit target 44 px high.
     * - `dashed`: a `chip` with a dashed border, for a button that adds an item.
     * - `dashed-large`: a `dashed` button on the color of a card, as high as a text button.
     * - `dashed-icon`: a round `dashed` button with only an Icon, such as the one after a row of Avatars.
     * - `dashed-row`: a `dashed` button as wide as its container, under the rows that it adds to.
     * @default 'primary'
     */
    variant?:
      | "primary"
      | "secondary"
      | "ghost"
      | "danger"
      | "danger-text"
      | "icon"
      | "icon-square"
      | "floating"
      | "floating-card"
      | "floating-icon"
      | "chip"
      | "dashed"
      | "dashed-large"
      | "dashed-icon"
      | "dashed-row";
  }>;

export function Button({
  variant = "primary",
  ...props
}: Readonly<ButtonProps>) {
  return (
    <AriaButton {...props} className="selah-button" data-variant={variant} />
  );
}
