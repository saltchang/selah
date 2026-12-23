import { useLingui } from "@lingui/react";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Plus, Users } from "@selah/ui/icons";
import { Link } from "@selah/ui/Link";
import { ManageLayout, type ManageNavItem } from "@selah/ui/ManageLayout";
import { Logo } from "@selah/ui-domain/Logo";
import type { ReactElement } from "react";
import type { Message } from "./errors";
import { newWorkTitle } from "./musicWorkLabels";

const messages = {
  area: /*i18n*/ { id: "admin.title", message: "Administration" },
  menu: /*i18n*/ { id: "admin.menu", message: "Menu" },
  back: /*i18n*/ { id: "admin.back", message: "Back to selah" },
};

const titles = {
  members: /*i18n*/ { id: "admin.members.title", message: "Church members" },
  newWork: newWorkTitle,
} satisfies Record<string, Message>;

type Screen = keyof typeof titles;

const screens: Readonly<
  Record<Screen, Readonly<Pick<ManageNavItem, "href" | "icon">>>
> = {
  members: { href: "/admin/members", icon: Users },
  newWork: { href: "/works/new", icon: Plus },
};

/** The frame of a managing screen, with links to the ones that the member can open. */
export function ManageArea({
  current,
  isAdministrator,
  children,
}: Readonly<{
  current: Screen;
  /** Only an administrator can open the members' page. */
  isAdministrator: boolean;
  children: (title: string) => Readonly<ReactElement>;
}>) {
  const { _ } = useLingui();
  const offered: readonly Screen[] = isAdministrator
    ? ["members", "newWork"]
    : ["newWork"];
  const title = _(titles[current]);
  return (
    <ManageLayout
      navigationLabel={_(messages.area)}
      menuLabel={_(messages.menu)}
      items={offered.map((id) => ({
        ...screens[id],
        id,
        label: _(titles[id]),
      }))}
      currentId={current}
      railHeader={<Logo />}
      railFooter={
        <Link variant="plain" href="/">
          {_(messages.back)}
        </Link>
      }
      header={
        <Breadcrumbs>
          <Breadcrumb>{_(messages.area)}</Breadcrumb>
          <Breadcrumb>{title}</Breadcrumb>
        </Breadcrumbs>
      }
    >
      {children(title)}
    </ManageLayout>
  );
}
