import type { Meta, StoryObj } from "@storybook/react-vite";
import { Ellipsis } from "lucide-react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { Icon } from "./Icon";
import {
  Menu,
  MenuItem,
  type MenuProps,
  MenuSeparator,
  MenuTrigger,
} from "./Menu";
import { expectFocusedTarget } from "./play";

const onAction = fn();

const meta = {
  component: Menu,
  args: {
    "aria-label": "Member actions",
    onAction,
    children: [
      <MenuItem key="role" id="role">
        Change the role
      </MenuItem>,
      <MenuItem key="resend" id="resend">
        Resend the invitation
      </MenuItem>,
      <MenuSeparator key="separator" />,
      <MenuItem key="remove" id="remove">
        Remove the member
      </MenuItem>,
    ],
  },
  // isOpen opens the story's MenuTrigger, so Esc and the items can still close the menu.
  render: ({ isOpen, ...args }: Readonly<MenuProps>) => (
    <MenuTrigger defaultOpen={isOpen}>
      <Button variant="icon" aria-label="Member actions">
        <Icon icon={Ellipsis} />
      </Button>
      <Menu {...args} />
    </MenuTrigger>
  ),
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Open: Story = { args: { isOpen: true } };
export const OpenDark: Story = { ...Open, ...dark };

export const Selected: Story = {
  args: {
    isOpen: true,
    selectionMode: "single",
    defaultSelectedKeys: ["resend"],
  },
};
export const SelectedDark: Story = { ...Selected, ...dark };

const item = (name: string): HTMLElement =>
  screen.getByRole("menuitem", { name });

export const Hovered: Story = {
  args: { isOpen: true },
  play: async () => {
    await userEvent.hover(item("Change the role"));
  },
};

export const Focused: Story = {
  args: { isOpen: true },
  play: async () => {
    await userEvent.keyboard("{ArrowDown}");
    await expectFocusedTarget("menuitem", "Change the role");
  },
};

export const Pressed: Story = {
  args: { isOpen: true },
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: item("Change the role"),
    });
  },
};

export const Disabled: Story = {
  args: { isOpen: true, disabledKeys: ["resend"] },
  play: async () =>
    expect(item("Resend the invitation")).toHaveAttribute(
      "aria-disabled",
      "true",
    ),
};

export const Keyboard: Story = {
  play: async () => {
    onAction.mockClear();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const menu = await screen.findByRole("menu", { name: "Member actions" });
    await expectFocusedTarget("menuitem", "Change the role");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(menu).not.toBeInTheDocument());
    await expectFocusedTarget("button", "Member actions");
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    await expect(onAction).toHaveBeenCalledWith("resend");
    await waitFor(() =>
      expect(screen.queryByRole("menu")).not.toBeInTheDocument(),
    );
    await expectFocusedTarget("button", "Member actions");
  },
};
