import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { Breadcrumb, Breadcrumbs, type BreadcrumbsProps } from "./Breadcrumbs";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";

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
export const Dark: Story = dark;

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
  // The padding keeps the focus outline, drawn outside the link, inside the screenshot.
  render: (args: Readonly<BreadcrumbsProps>) => (
    <div className="p-1">
      <Breadcrumbs {...args} />
    </div>
  ),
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

// Regression for issue #159: React Aria marks the current page as disabled, and the disabled state made it half
// transparent, fainter than the pages above it.
export const Issue159CurrentPageOpaque: Story = {
  play: async () => {
    const current = await screen.findByRole("link", { name: "Piano version" });
    await expectMeasures(() => current, { opacity: 1, color: "ink" });
  },
};

// Issue #159: the prototype separates the pages with a slash, 8 px from the text at each side.
export const Issue159Slash: Story = {
  play: async () => {
    const library = await screen.findByRole("link", { name: "Library" });
    const separators = screen.getAllByText("/");
    await expect(separators).toHaveLength(2);
    await expectMeasures(() => library, {
      fontSize: 15,
      fontWeight: 500,
      color: "ink-mute",
      paddingInline: 4,
    });
    await expectMeasures(() => separators[0] ?? document.body, {
      paddingInline: 4,
      color: "line",
    });
  },
};
export const Issue159SlashDark: Story = { ...Issue159Slash, ...dark };

// Issue #159: on the version's page of the prototype, the pages above the current one are underlined.
export const Issue159Underlined: Story = {
  args: { variant: "underlined" },
  play: async () => {
    const work = await screen.findByRole("link", { name: "Amazing Grace" });
    await expectMeasures(() => work, { color: "ink-soft" });
    await expect(getComputedStyle(work).textDecorationLine).toBe("underline");
    const current = screen.getByRole("link", { name: "Piano version" });
    await expectMeasures(() => current, { color: "ink" });
    await expect(getComputedStyle(current).textDecorationLine).toBe("none");
  },
};
export const Issue159UnderlinedDark: Story = { ...Issue159Underlined, ...dark };
