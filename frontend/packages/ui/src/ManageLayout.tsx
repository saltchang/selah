import { Menu } from "lucide-react";
import { useState } from "react";
import { DialogTrigger, Link } from "react-aria-components";
import { Badge } from "./Badge";
import { Button } from "./Button";
import type { Content } from "./content";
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
    <ul className="selah-manage-layout-nav">
      {items.map(({ id, label, href, icon, count, isDisabled }) => (
        <li key={id}>
          <Link
            href={href}
            isDisabled={isDisabled}
            aria-current={id === currentId ? "page" : undefined}
            onPress={onNavigate}
            className="selah-manage-layout-link"
          >
            <Icon icon={icon} />
            <span className="selah-manage-layout-link-label">{label}</span>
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
    <div className="selah-manage-layout">
      <nav aria-label={navigationLabel} className="selah-manage-layout-rail">
        <NavList items={items} currentId={currentId} />
      </nav>
      <div className="selah-manage-layout-content">
        <header className="selah-manage-layout-bar">
          <div className="selah-manage-layout-menu">
            <DialogTrigger isOpen={isMenuOpen} onOpenChange={setMenuOpen}>
              <Button variant="ghost">
                <>
                  <Icon icon={Menu} />
                  {menuLabel}
                </>
              </Button>
              <Popover aria-label={navigationLabel} placement="bottom start">
                <nav
                  aria-label={navigationLabel}
                  className="selah-manage-layout-popover"
                >
                  <NavList
                    items={items}
                    currentId={currentId}
                    onNavigate={() => setMenuOpen(false)}
                  />
                </nav>
              </Popover>
            </DialogTrigger>
          </div>
          <div className="selah-manage-layout-header">{header}</div>
        </header>
        <main className="selah-manage-layout-main">{children}</main>
      </div>
    </div>
  );
}
