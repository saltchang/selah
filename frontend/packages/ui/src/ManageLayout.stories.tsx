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
import { text } from "./storyText";

const meta = {
  component: ManageLayout,
  args: {
    navigationLabel: text("管理", "Admin"),
    menuLabel: text("選單", "Menu"),
    currentId: "members",
    items: [
      {
        id: "dashboard",
        label: text("總覽", "Dashboard"),
        href: "#dashboard",
        icon: LayoutDashboard,
      },
      {
        id: "members",
        label: text("成員", "Members"),
        href: "#members",
        icon: Users,
      },
      {
        id: "library",
        label: text("曲庫", "Library"),
        href: "#library",
        icon: Library,
      },
      {
        id: "reports",
        label: text("回報", "Reports"),
        href: "#reports",
        icon: Inbox,
        count: 7,
      },
    ],
    header: [
      <Breadcrumbs key="crumbs">
        <Breadcrumb id="admin" href="#admin">
          {text("管理", "Admin")}
        </Breadcrumb>
        <Breadcrumb id="members">{text("成員", "Members")}</Breadcrumb>
      </Breadcrumbs>,
      <span key="role" className="font-mono text-fs-3xs text-ink-mute">
        {text("管理 · Grace", "Admin · Grace")}
      </span>,
    ],
    children: (
      <p className="text-fs-sm text-ink-soft">
        {text("教會的成員。", "The members of the church.")}
      </p>
    ),
  },
} satisfies Meta<typeof ManageLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

const link = (name: string) =>
  within(
    screen.getByRole("navigation", { name: text("管理", "Admin") }),
  ).getByRole("link", {
    name: (accessibleName: string) => accessibleName.startsWith(name),
  });

// At the xl breakpoint and wider, the navigation is a rail at the side.
// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Wide: Story = {
  ...viewport(1200),
  play: async () => {
    await expect(
      screen.getByRole("navigation", { name: text("管理", "Admin") }),
    ).toBeVisible();
    await expect(link(text("成員", "Members"))).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      screen.queryByRole("button", { name: text("選單", "Menu") }),
    ).toBeNull();
    await expectMeasures(() => link(text("成員", "Members")), { fontSize: 14 });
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
      screen.queryByRole("navigation", { name: text("管理", "Admin") }),
    ).toBeNull();
    await expect(
      screen.getByRole("button", { name: text("選單", "Menu") }),
    ).toBeVisible();
  },
};
export const NarrowDark: Story = {
  ...Narrow,
  globals: { ...Narrow.globals, ...dark.globals },
};

export const Hovered: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.hover(link(text("曲庫", "Library")));
  },
};

export const Pressed: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: link(text("曲庫", "Library")),
    });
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
  tags: ["!dev"],
  ...viewport(1200),
  play: async () => {
    await userEvent.tab();
    await expect(link(text("總覽", "Dashboard"))).toHaveFocus();
    await expectFocusTarget();
    await userEvent.tab();
    await expect(link(text("成員", "Members"))).toHaveFocus();
    await expectFocusTarget();
  },
};

export const NarrowKeyboard: Story = {
  tags: ["!dev"],
  ...viewport(1199),
  play: async () => {
    await userEvent.tab();
    await expectFocusedTarget("button", text("選單", "Menu"));
    await userEvent.keyboard("{Enter}");
    const navigation = await screen.findByRole("navigation", {
      name: text("管理", "Admin"),
    });
    await waitFor(() => expect(navigation).toBeVisible());
    await userEvent.tab();
    await waitFor(() => expect(link(text("總覽", "Dashboard"))).toHaveFocus());
    await expectFocusTarget();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(navigation).not.toBeInTheDocument());
    await expectFocusedTarget("button", text("選單", "Menu"));
  },
};

// Issue #159: the prototype's rail holds the logo at the top and the way back at the bottom.
const railSlots = {
  railHeader: (
    <span className="text-fs-3xs text-ink-mute">
      {text("管理 · Grace Church", "Admin · Grace Church")}
    </span>
  ),
  railFooter: (
    <Link variant="chip" href="#home">
      {text("回到 Selah", "Back to Selah")}
    </Link>
  ),
} as const;
// Issue #159: the prototype's rail marks the current page with a gold icon and a gold line at the start.
export const WithHeaderAndFooter: Story = {
  ...viewport(1200),
  parameters: { layout: "fullscreen" },
  args: { ...railSlots, currentId: "reports" },
  play: async () => {
    const current = () => link(text("回報", "Reports"));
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
    await expectMeasures(iconOf(text("回報", "Reports")), { color: "gold" });
    await expectMeasures(iconOf(text("曲庫", "Library")), {
      color: "ink-mute",
    });
    await expectMeasures(() => within(current()).getByText("7"), {
      fontSize: 12,
      color: "gold-text",
      backgroundColor: "selected",
      borderColor: "transparent",
    });
    const top = (find: Find) => find().getBoundingClientRect().top;
    const back = () =>
      screen.getByRole("link", { name: text("回到 Selah", "Back to Selah") });
    await expect(top(() => screen.getByText(/Grace Church/))).toBeLessThan(
      top(() => link(text("總覽", "Dashboard"))),
    );
    await expect(top(back)).toBeGreaterThan(top(current));
    await expect(back().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    );
  },
};
export const WithHeaderAndFooterDark: Story = {
  ...WithHeaderAndFooter,
  globals: { ...WithHeaderAndFooter.globals, ...dark.globals },
};

// Issue #159: below the xl breakpoint, the popover of the menu holds the same header and footer.
export const NarrowWithHeaderAndFooter: Story = {
  ...viewport(1199),
  args: railSlots,
  play: async () => {
    await userEvent.click(
      screen.getByRole("button", { name: text("選單", "Menu") }),
    );
    await waitFor(() => expect(link(text("總覽", "Dashboard"))).toBeVisible());
    const navigation = within(screen.getByRole("navigation"));
    await expect(navigation.getByText(/Grace Church/)).toBeVisible();
    await expect(
      navigation.getByRole("link", {
        name: text("回到 Selah", "Back to Selah"),
      }),
    ).toBeVisible();
  },
};
