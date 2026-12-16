// Based on starters/tailwind/src/Link.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the `inline` and `chip` variants with design tokens only; no className or style.
import {
  Link as AriaLink,
  type LinkProps as AriaLinkProps,
  type LinkRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import { focusRing } from "./focusRing";

export type LinkProps = Pick<
  AriaLinkProps,
  "href" | "download" | "onPress" | "isDisabled" | "aria-current"
> &
  Readonly<{
    children: string;
    /**
     * - `inline`: an underlined link in a sentence. Like other links in text, it keeps the line's height
     *   (WCAG 2.5.8 exempts it from the target size).
     * - `chip`: a round link, such as a version; a transparent area makes its hit target 44 px.
     * @default 'inline'
     */
    variant?: "inline" | "chip";
  }>;

const link = tv({
  extend: focusRing,
  base: "font-sans transition disabled:cursor-default disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    variant: {
      inline:
        "rounded-sm text-ink underline decoration-ink-faint underline-offset-4 hover:decoration-ink",
      chip: "relative inline-flex h-9 min-w-hit-min items-center justify-center rounded-full border border-ink-faint px-3 text-fs-2xs text-ink-soft no-underline before:absolute before:-inset-y-1 before:inset-x-0 hover:bg-hover pressed:bg-pressed",
    },
  },
  defaultVariants: { variant: "inline" },
});

// A Link with `href` navigates through the RouterProvider of the screen that uses it.
export function Link({ variant, ...props }: Readonly<LinkProps>) {
  return (
    <AriaLink
      {...props}
      className={(renderProps: Readonly<LinkRenderProps>) =>
        link({ ...renderProps, variant })
      }
    />
  );
}
