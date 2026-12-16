// Based on starters/tailwind/src/Breadcrumbs.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: a link is at least 44 × 44 px and the current page shows no hover or pressed state, with design tokens
// only; no className or style.
import { ChevronRight } from "lucide-react";
import {
  Breadcrumb as AriaBreadcrumb,
  Breadcrumbs as AriaBreadcrumbs,
  Link,
  type BreadcrumbProps as AriaBreadcrumbProps,
  type BreadcrumbsProps as AriaBreadcrumbsProps,
  type LinkRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Content } from "./content";
import { focusRing } from "./focusRing";

export type BreadcrumbsProps = Pick<
  AriaBreadcrumbsProps<object>,
  "isDisabled"
> &
  Readonly<{ children: Content }>;

export function Breadcrumbs(props: Readonly<BreadcrumbsProps>) {
  return (
    <AriaBreadcrumbs
      {...props}
      className="flex min-w-0 flex-wrap items-center font-sans text-fs-sm"
    />
  );
}

const link = tv({
  extend: focusRing,
  base: "inline-flex min-h-hit-min min-w-hit-min items-center justify-center rounded-sm px-1 text-ink-mute underline-offset-4 transition",
  variants: {
    isCurrent: {
      true: "font-medium text-ink",
      false: "cursor-pointer hover:text-ink hover:underline pressed:bg-pressed",
    },
    isDisabled: { true: "opacity-50" },
  },
});

export type BreadcrumbProps = Omit<
  AriaBreadcrumbProps,
  "className" | "style" | "children"
> &
  Readonly<{
    children: string;
    /** The URL of the page. The last breadcrumb is the current page and needs none. */
    href?: string;
  }>;

export function Breadcrumb({
  children,
  href,
  ...props
}: Readonly<BreadcrumbProps>) {
  return (
    <AriaBreadcrumb {...props} className="flex items-center">
      {({ isCurrent }: Readonly<{ isCurrent: boolean }>) => (
        <>
          <Link
            href={href}
            className={(renderProps: Readonly<LinkRenderProps>) =>
              link({ ...renderProps, isCurrent })
            }
          >
            {children}
          </Link>
          {isCurrent ? null : (
            <ChevronRight
              aria-hidden
              strokeWidth={1.5}
              className="size-4 text-ink-faint"
            />
          )}
        </>
      )}
    </AriaBreadcrumb>
  );
}
