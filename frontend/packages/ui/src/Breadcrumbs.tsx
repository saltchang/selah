// Based on starters/tailwind/src/Breadcrumbs.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: a slash separates the pages, a link is at least 44 × 44 px and the current page shows no hover or pressed
// state, with design tokens only; no className or style.
import {
  Breadcrumb as AriaBreadcrumb,
  Breadcrumbs as AriaBreadcrumbs,
  Link,
  type BreadcrumbProps as AriaBreadcrumbProps,
  type BreadcrumbsProps as AriaBreadcrumbsProps,
  type LinkProps,
} from "react-aria-components";
import type { Content } from "./content";

export type BreadcrumbsProps = Pick<
  AriaBreadcrumbsProps<object>,
  "isDisabled"
> &
  Readonly<{
    /**
     * - `plain`: the pages above the current one get an underline on hover.
     * - `underlined`: they always have one, such as on the version's page.
     * @default 'plain'
     */
    variant?: "plain" | "underlined";
    children: Content;
  }>;

export function Breadcrumbs({
  variant = "plain",
  ...props
}: Readonly<BreadcrumbsProps>) {
  return (
    <AriaBreadcrumbs
      {...props}
      className="selah-breadcrumbs"
      data-variant={variant}
    />
  );
}

export type BreadcrumbProps = Omit<
  AriaBreadcrumbProps,
  "className" | "style" | "children"
> &
  Readonly<{
    children: string;
    /** The URL of the page. The last breadcrumb is the current page and needs none. */
    href?: string;
    /** What the RouterProvider of the screen gets with the URL. */
    routerOptions?: LinkProps["routerOptions"];
  }>;

export function Breadcrumb({
  children,
  href,
  routerOptions,
  ...props
}: Readonly<BreadcrumbProps>) {
  return (
    <AriaBreadcrumb {...props} className="selah-breadcrumb">
      {({ isCurrent }: Readonly<{ isCurrent: boolean }>) => (
        <>
          <Link
            href={href}
            routerOptions={routerOptions}
            className="selah-breadcrumb-link"
          >
            {children}
          </Link>
          {isCurrent ? null : (
            <span aria-hidden className="selah-breadcrumb-separator">
              /
            </span>
          )}
        </>
      )}
    </AriaBreadcrumb>
  );
}
