// Based on starters/tailwind/src/ToggleButton.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a round 44 px button, and a filled background when it is on; no className or style.
import type { ReactElement } from "react";
import {
  ToggleButton as AriaToggleButton,
  type ToggleButtonProps as AriaToggleButtonProps,
  type ToggleButtonRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import { focusRing } from "./focusRing";

export type ToggleButtonProps = Omit<
  AriaToggleButtonProps,
  "className" | "style" | "children"
> &
  Readonly<{
    /** Text, an Icon, or both. Give an Icon without text `aria-label`. */
    children: string | Readonly<ReactElement>;
  }>;

// When it is on, the button is filled, so the state shows by more than a color.
const toggle = tv({
  extend: focusRing,
  base: "inline-flex h-hit-min min-w-hit-min shrink-0 cursor-default items-center justify-center gap-2 rounded-full border px-3 font-sans text-fs-xs font-medium transition pressed:scale-pressed motion-reduce:pressed:scale-100 disabled:opacity-50 forced-color-adjust-none",
  variants: {
    isSelected: {
      false:
        "border-ink-faint text-ink hover:bg-hover pressed:bg-pressed forced-colors:bg-[ButtonFace] forced-colors:text-[ButtonText]",
      true: "border-primary bg-primary text-on-primary hover:bg-primary-hover forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
    },
  },
});

export function ToggleButton(props: Readonly<ToggleButtonProps>) {
  return (
    <AriaToggleButton
      {...props}
      className={(
        renderProps: Readonly<Omit<ToggleButtonRenderProps, "state">>,
      ) => toggle(renderProps)}
    />
  );
}
