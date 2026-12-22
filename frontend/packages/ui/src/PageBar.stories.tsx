import type { Meta, StoryObj } from "@storybook/react-vite";
import { Pencil, Share2 } from "lucide-react";
import { expect, fn, screen, userEvent } from "storybook/test";
import { Breadcrumb, Breadcrumbs } from "./Breadcrumbs";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { PageBar } from "./PageBar";
import { dark } from "./play";
import { expectFocusTarget } from "./storyChecks";

const onBack = fn();

const meta = {
  component: PageBar,
  args: {
    back: { label: "返回", onPress: onBack },
    children: (
      <Breadcrumbs>
        <Breadcrumb id="work" href="#work">
          奇異恩典
        </Breadcrumb>
        <Breadcrumb id="version">鋼琴版</Breadcrumb>
      </Breadcrumbs>
    ),
    actions: [
      <Button key="share" variant="icon" aria-label="分享">
        <Icon icon={Share2} />
      </Button>,
      <Button key="edit" variant="ghost">
        <>
          <Icon icon={Pencil} />
          編輯
        </>
      </Button>,
    ],
  },
} satisfies Meta<typeof PageBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const TitleOnly: Story = {
  args: { back: undefined, actions: undefined, children: "歌單" },
};
export const TitleOnlyDark: Story = { ...TitleOnly, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    for (const [role, name] of [
      ["button", "返回"],
      ["link", "奇異恩典"],
      ["button", "分享"],
      ["button", "編輯"],
    ] as const) {
      await userEvent.tab();
      await expect(screen.getByRole(role, { name })).toHaveFocus();
      await expectFocusTarget();
    }
    for (let step = 0; step < 3; step += 1) {
      await userEvent.tab({ shift: true });
    }
    await expect(screen.getByRole("button", { name: "返回" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onBack).toHaveBeenCalledOnce();
  },
};
