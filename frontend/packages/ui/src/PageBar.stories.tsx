import type { Meta, StoryObj } from "@storybook/react-vite";
import { Pencil, Share2 } from "lucide-react";
import { expect, fn, screen, userEvent } from "storybook/test";
import { Breadcrumb, Breadcrumbs } from "./Breadcrumbs";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { PageBar } from "./PageBar";
import { dark } from "./play";
import { expectFocusTarget } from "./storyChecks";
import { text } from "./storyText";

const onBack = fn();

const meta = {
  component: PageBar,
  args: {
    back: { label: text("返回", "Back"), onPress: onBack },
    children: (
      <Breadcrumbs>
        <Breadcrumb id="work" href="#work">
          {text("奇異恩典", "Amazing Grace")}
        </Breadcrumb>
        <Breadcrumb id="version">{text("鋼琴版", "Piano version")}</Breadcrumb>
      </Breadcrumbs>
    ),
    actions: [
      <Button key="share" variant="icon" aria-label={text("分享", "Share")}>
        <Icon icon={Share2} />
      </Button>,
      <Button key="edit" variant="ghost">
        <>
          <Icon icon={Pencil} />
          {text("編輯", "Edit")}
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
  args: {
    back: undefined,
    actions: undefined,
    children: text("歌單", "Playlist"),
  },
};
export const TitleOnlyDark: Story = { ...TitleOnly, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    for (const [role, name] of [
      ["button", text("返回", "Back")],
      ["link", text("奇異恩典", "Amazing Grace")],
      ["button", text("分享", "Share")],
      ["button", text("編輯", "Edit")],
    ] as const) {
      await userEvent.tab();
      await expect(screen.getByRole(role, { name })).toHaveFocus();
      await expectFocusTarget();
    }
    for (let step = 0; step < 3; step += 1) {
      await userEvent.tab({ shift: true });
    }
    await expect(
      screen.getByRole("button", { name: text("返回", "Back") }),
    ).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onBack).toHaveBeenCalledOnce();
  },
};
