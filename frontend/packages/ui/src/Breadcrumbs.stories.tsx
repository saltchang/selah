import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { Breadcrumb, Breadcrumbs } from "./Breadcrumbs";
import { expectFocusTarget } from "./storyChecks";

const meta = {
  component: Breadcrumbs,
  args: {
    children: [
      <Breadcrumb key="library" id="library" href="#library">
        Library
      </Breadcrumb>,
      <Breadcrumb key="work" id="work" href="#work">
        Amazing Grace
      </Breadcrumb>,
      <Breadcrumb key="version" id="version">
        Piano version
      </Breadcrumb>,
    ],
  },
} satisfies Meta<typeof Breadcrumbs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Dark: Story = { globals: { theme: "dark" } };

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(await screen.findByRole("link", { name: "Library" }));
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: await screen.findByRole("link", { name: "Library" }),
    });
  },
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Keyboard: Story = {
  play: async () => {
    const library = await screen.findByRole("link", { name: "Library" });
    await userEvent.tab();
    await expect(library).toHaveFocus();
    await expectFocusTarget();
    await userEvent.tab();
    await expect(
      screen.getByRole("link", { name: "Amazing Grace" }),
    ).toHaveFocus();
    await expectFocusTarget();
    await expect(
      screen.getByRole("link", { name: "Piano version" }),
    ).toHaveAttribute("aria-current", "page");
  },
};

// React Aria Components name the list of breadcrumbs for screen readers in the locale of the Storybook toolbar.
export const English: Story = {
  globals: { locale: "en" },
  play: async () => {
    await expect(await screen.findByRole("list")).toHaveAccessibleName(
      "Breadcrumbs",
    );
  },
};

export const TraditionalChinese: Story = {
  globals: { locale: "zh-Hant-TW" },
  play: async () => {
    await expect(await screen.findByRole("list")).toHaveAccessibleName(
      "導覽列",
    );
  },
};
