import { Menu } from "lucide-react";
import { useState } from "react";
import {
  DialogTrigger,
  Link,
  type LinkRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import { Badge } from "./Badge";
import { Button } from "./Button";
import type { Content } from "./content";
import { focusRing } from "./focusRing";
import { Icon, type IconProps } from "./Icon";
import { Popover } from "./Popover";

export type ManageNavItem = Readonly<{
  id: string;
  label: string;
  href: string;
  icon: IconProps["icon"];
  /** A count after the label, such as the number of open reports. */
  count?: number;
  /** An item that the member's role cannot open. */
  isDisabled?: boolean;
}>;

export type ManageLayoutProps = Readonly<{
  /** The name of the navigation for screen readers, such as the name of the admin area. */
  navigationLabel: string;
  /** The text of the button that opens the navigation below the xl breakpoint. */
  menuLabel: string;
  items: readonly ManageNavItem[];
  /** The `id` of the item of the current screen. */
  currentId: string;
  /** The top bar's content after the menu button, such as Breadcrumbs and the member's role. */
  header: Content;
  children: Content;
}>;

const item = tv({
  extend: focusRing,
  base: "flex min-h-hit-min cursor-default items-center gap-3 rounded-md px-3 text-fs-xs font-medium text-ink-soft transition hover:bg-hover hover:text-ink pressed:bg-pressed disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    isCurrent: { true: "bg-card text-ink shadow-card" },
  },
});

function NavList({
  items,
  currentId,
  onNavigate,
}: Readonly<{
  items: readonly ManageNavItem[];
  currentId: string;
  onNavigate?: () => void;
}>) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ id, label, href, icon, count, isDisabled }) => (
        <li key={id}>
          <Link
            href={href}
            isDisabled={isDisabled}
            aria-current={id === currentId ? "page" : undefined}
            onPress={onNavigate}
            className={(renderProps: Readonly<LinkRenderProps>) =>
              item({ ...renderProps, isCurrent: id === currentId })
            }
          >
            <Icon icon={icon} />
            <span className="min-w-0 flex-1">{label}</span>
            {count === undefined ? null : <Badge tone="gold">{count}</Badge>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The layout of a managing screen. At the xl breakpoint and wider, the navigation is a rail at the side; below it, a
 * button in the top bar opens the navigation in a popover.
 */
export function ManageLayout({
  navigationLabel,
  menuLabel,
  items,
  currentId,
  header,
  children,
}: ManageLayoutProps) {
  const [isMenuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex min-h-full bg-paper font-sans text-ink">
      <nav
        aria-label={navigationLabel}
        className="hidden w-60 shrink-0 border-e border-line bg-paper-soft p-3 xl:block"
      >
        <NavList items={items} currentId={currentId} />
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-hit-min items-center gap-3 border-b border-line px-4 py-2 sm:px-8">
          <div className="xl:hidden">
            <DialogTrigger isOpen={isMenuOpen} onOpenChange={setMenuOpen}>
              <Button variant="ghost">
                <>
                  <Icon icon={Menu} />
                  {menuLabel}
                </>
              </Button>
              <Popover aria-label={navigationLabel} placement="bottom start">
                <nav aria-label={navigationLabel} className="w-60">
                  <NavList
                    items={items}
                    currentId={currentId}
                    onNavigate={() => setMenuOpen(false)}
                  />
                </nav>
              </Popover>
            </DialogTrigger>
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
            {header}
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
