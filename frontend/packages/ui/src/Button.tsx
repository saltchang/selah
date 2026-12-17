// Based on starters/tailwind/src/Button.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the variants and sizes of the design system's component list, with design tokens only; no pending state,
// className or style.
import type { ReactElement } from "react";
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
  type ButtonRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import { focusRing } from "./focusRing";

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

const button = tv({
  extend: focusRing,
  base: "relative inline-flex max-w-full shrink-0 cursor-default items-center justify-center gap-2 rounded-button border border-transparent font-sans font-medium text-center transition pressed:scale-pressed motion-reduce:pressed:scale-100 disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    variant: {
      primary:
        "min-h-hit-min py-2 bg-primary px-5 text-fs-xs text-on-primary hover:bg-primary-hover",
      secondary:
        "min-h-hit-min py-2 border-ink-faint px-5 text-fs-xs text-ink hover:bg-hover pressed:bg-pressed",
      ghost:
        "min-h-hit-min py-2 px-4 text-fs-xs text-ink hover:bg-hover pressed:bg-pressed",
      danger:
        "min-h-hit-min py-2 border-danger px-5 text-fs-xs text-danger hover:bg-hover pressed:bg-pressed",
      icon: "size-hit-min text-ink hover:bg-hover pressed:bg-pressed",
      floating:
        "min-h-hit-min py-2 bg-primary px-6 text-fs-xs text-on-primary shadow-popover hover:bg-primary-hover",
      chip: "h-9 min-w-hit-min border-ink-faint px-3 text-fs-2xs text-ink-soft before:absolute before:-inset-y-1.25 before:-inset-x-px hover:bg-hover pressed:bg-pressed",
    },
  },
  defaultVariants: { variant: "primary" },
});

export function Button({ variant, ...props }: Readonly<ButtonProps>) {
  return (
    <AriaButton
      {...props}
      className={(renderProps: Readonly<ButtonRenderProps>) =>
        button({ ...renderProps, variant })
      }
    />
  );
}
