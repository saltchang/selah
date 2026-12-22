import type { Meta, StoryObj } from "@storybook/react-vite";
import { Inbox, LayoutDashboard, Library, Users } from "lucide-react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { Breadcrumb, Breadcrumbs } from "./Breadcrumbs";
import { Link } from "./Link";
import { ManageLayout, type ManageNavItem } from "./ManageLayout";
import { dark, expectFocusedTarget, viewport } from "./play";
import {
  closest,
  expectFocusTarget,
  expectMeasures,
  type Find,
} from "./storyChecks";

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

// Issue #159: the prototype's rail holds the logo at the top and the way back at the bottom. It marks the current page
// with a gold icon and a gold line at the start.
const railSlots = {
  railHeader: (
    <span className="text-fs-3xs text-ink-mute">Admin · Grace Church</span>
  ),
  railFooter: (
    <Link variant="chip" href="#home">
      Back to Selah
    </Link>
  ),
} as const;
export const Issue159Rail: Story = {
  ...viewport(1200),
  parameters: { layout: "fullscreen" },
  args: { ...railSlots, currentId: "reports" },
  play: async () => {
    const current = () => link("Reports");
    const iconOf = (name: string) => () =>
      link(name).querySelector("svg") ?? document.body;
    const rail = closest(current, ".selah-manage-layout-rail");
    await expectMeasures(rail, { width: 232, backgroundColor: "paper-soft" });
    await expectMeasures(current, {
      height: 44,
      fontSize: 14,
      fontWeight: 500,
      color: "ink",
      backgroundColor: "card",
      borderRadius: 8,
      paddingInline: 14,
      gap: 12,
    });
    await expect(
      getComputedStyle(current(), "::before").borderInlineStartWidth,
    ).toBe("2px");
    await expectMeasures(iconOf("Reports"), { color: "gold" });
    await expectMeasures(iconOf("Library"), { color: "ink-mute" });
    await expectMeasures(() => within(current()).getByText("7"), {
      fontSize: 12,
      color: "gold-text",
      backgroundColor: "selected",
      borderColor: "transparent",
    });
    const top = (find: Find) => find().getBoundingClientRect().top;
    const back = () => screen.getByRole("link", { name: "Back to Selah" });
    await expect(top(() => screen.getByText(/Grace Church/))).toBeLessThan(
      top(() => link("Dashboard")),
    );
    await expect(top(back)).toBeGreaterThan(top(current));
    await expect(back().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    );
  },
};
export const Issue159RailDark: Story = {
  ...Issue159Rail,
  globals: { ...Issue159Rail.globals, ...dark.globals },
};

// Below the xl breakpoint, the popover of the menu holds the same header and footer.
export const Issue159RailNarrow: Story = {
  ...viewport(1199),
  args: railSlots,
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    await waitFor(() => expect(link("Dashboard")).toBeVisible());
    const navigation = within(screen.getByRole("navigation"));
    await expect(navigation.getByText(/Grace Church/)).toBeVisible();
    await expect(
      navigation.getByRole("link", { name: "Back to Selah" }),
    ).toBeVisible();
  },
};
