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
} from "react-aria-components";
import type { Content } from "./content";

export type BreadcrumbsProps = Pick<
  AriaBreadcrumbsProps<object>,
  "isDisabled"
> &
  Readonly<{ children: Content }>;

export function Breadcrumbs(props: Readonly<BreadcrumbsProps>) {
  return <AriaBreadcrumbs {...props} className="selah-breadcrumbs" />;
}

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
    <AriaBreadcrumb {...props} className="selah-breadcrumb">
      {({ isCurrent }: Readonly<{ isCurrent: boolean }>) => (
        <>
          <Link href={href} className="selah-breadcrumb-link">
            {children}
          </Link>
          {isCurrent ? null : (
            <ChevronRight
              aria-hidden
              strokeWidth={1.5}
              className="selah-breadcrumb-separator"
            />
          )}
        </>
      )}
    </AriaBreadcrumb>
  );
}
