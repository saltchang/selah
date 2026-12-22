import type { Meta, StoryObj } from "@storybook/react-vite";
import { Inbox, LayoutDashboard, Library, Users } from "lucide-react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { Breadcrumb, Breadcrumbs } from "./Breadcrumbs";
import { ManageLayout, type ManageNavItem } from "./ManageLayout";
import { dark, expectFocusedTarget, viewport } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";

const meta = {
  component: ManageLayout,
  args: {
    navigationLabel: "Admin",
    menuLabel: "Menu",
    currentId: "members",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "#dashboard",
        icon: LayoutDashboard,
      },
      { id: "members", label: "Members", href: "#members", icon: Users },
      { id: "library", label: "Library", href: "#library", icon: Library },
      {
        id: "reports",
        label: "Reports",
        href: "#reports",
        icon: Inbox,
        count: 7,
      },
    ],
    header: [
      <Breadcrumbs key="crumbs">
        <Breadcrumb id="admin" href="#admin">
          Admin
        </Breadcrumb>
        <Breadcrumb id="members">Members</Breadcrumb>
      </Breadcrumbs>,
      <span key="role" className="font-mono text-fs-3xs text-ink-mute">
        Admin · Grace
      </span>,
    ],
    children: (
      <p className="text-fs-sm text-ink-soft">The members of the church.</p>
    ),
  },
} satisfies Meta<typeof ManageLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

const link = (name: string) =>
  within(screen.getByRole("navigation", { name: "Admin" })).getByRole("link", {
    name: (accessibleName: string) => accessibleName.startsWith(name),
  });

// At the xl breakpoint and wider, the navigation is a rail at the side.
export const Wide: Story = {
  ...viewport(1200),
  play: async () => {
    await expect(
      screen.getByRole("navigation", { name: "Admin" }),
    ).toBeVisible();
    await expect(link("Members")).toHaveAttribute("aria-current", "page");
    await expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
  },
};
export const WideDark: Story = {
  ...Wide,
  globals: { ...Wide.globals, ...dark.globals },
};

// Below the xl breakpoint, the navigation is in a popover that the menu button opens.
export const Narrow: Story = {
  ...viewport(1199),
  play: async () => {
    await expect(
      screen.queryByRole("navigation", { name: "Admin" }),
    ).toBeNull();
    await expect(screen.getByRole("button", { name: "Menu" })).toBeVisible();
  },
};
export const NarrowDark: Story = {
  ...Narrow,
  globals: { ...Narrow.globals, ...dark.globals },
};

export const Hovered: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.hover(link("Library"));
  },
};

export const Pressed: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.pointer({ keys: "[MouseLeft>]", target: link("Library") });
  },
};

export const Disabled: Story = {
  ...viewport(1200),
  args: {
    items: meta.args.items.map((item: Readonly<ManageNavItem>) => ({
      ...item,
      isDisabled: item.id === "library",
    })),
  },
};

export const Keyboard: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.tab();
    await expect(link("Dashboard")).toHaveFocus();
    await expectFocusTarget();
    await userEvent.tab();
    await expect(link("Members")).toHaveFocus();
    await expectFocusTarget();
  },
};

export const NarrowKeyboard: Story = {
  ...viewport(1199),
  play: async () => {
    await userEvent.tab();
    await expectFocusedTarget("button", "Menu");
    await userEvent.keyboard("{Enter}");
    const navigation = await screen.findByRole("navigation", { name: "Admin" });
    await waitFor(() => expect(navigation).toBeVisible());
    await userEvent.tab();
    await waitFor(() => expect(link("Dashboard")).toHaveFocus());
    await expectFocusTarget();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(navigation).not.toBeInTheDocument());
    await expectFocusedTarget("button", "Menu");
  },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  ...viewport(1200),
  play: async () => {
    await expectMeasures(() => link("Members"), { fontSize: 14 });
  },
};
