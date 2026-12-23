// Based on starters/tailwind/src/Link.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the `inline`, `plain` and `chip` variants with design tokens only; no className or style.
import type { ReactElement } from "react";
import {
  Link as AriaLink,
  type LinkProps as AriaLinkProps,
} from "react-aria-components";

export type LinkProps = Pick<
  AriaLinkProps,
  | "href"
  | "routerOptions"
  | "download"
  | "onPress"
  | "isDisabled"
  | "aria-current"
> &
  Readonly<{
    /** The text, or an element that shows only text, such as Highlight. */
    children: string | Readonly<ReactElement>;
    /**
     * - `inline`: an underlined link in a sentence. Like other links in text, it keeps the line's height
     *   (WCAG 2.5.8 exempts it from the target size).
     * - `plain`: a quiet link that stands alone, such as the one to all the items of a section; a transparent area
     *   makes its hit target 44 px high.
     * - `chip`: a round link, such as a version; a transparent area makes its hit target 44 px. With `aria-current`,
     *   it shows that it is the current one.
     * @default 'inline'
     */
    variant?: "inline" | "plain" | "chip";
  }>;

// A Link with `href` navigates through the RouterProvider of the screen that uses it.
export function Link({ variant = "inline", ...props }: Readonly<LinkProps>) {
  return <AriaLink {...props} className="selah-link" data-variant={variant} />;
}
