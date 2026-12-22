import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { AcceptInvitation } from "web/ui/AcceptInvitation";
import { fails, nothing, page, succeeds } from "./page";

const held = (status: "pending" | "accepted" | "expired") => ({
  heldInvitation: () =>
    Promise.resolve({
      ok: true as const,
      value: { email: "guest@example.com", status },
    }),
  accept: succeeds,
});

const meta = {
  ...page,
  title: "Pages/AcceptInvitation",
  component: AcceptInvitation,
  args: {
    invitation: held("pending"),
    token: "sample",
    googleUrl: "/api/v1/sign-in/google",
    onAccepted: nothing,
  },
  play: async () => {
    await screen.findByRole("textbox", { name: /姓名|name/iu });
  },
} satisfies Meta<typeof AcceptInvitation>;

export default meta;
type Story = StoryObj<typeof meta>;

const showsAlert = async () => {
  await screen.findByRole("alert");
};

export const Default: Story = {};

export const Loading: Story = {
  args: {
    invitation: {
      heldInvitation: () => new Promise<never>(() => {}),
      accept: succeeds,
    },
  },
  play: page.play,
};

export const LoadFailed: Story = {
  args: { invitation: { heldInvitation: fails, accept: fails } },
  play: showsAlert,
};

export const Used: Story = {
  args: { invitation: held("accepted") },
  play: showsAlert,
};

export const Expired: Story = {
  args: { invitation: held("expired") },
  play: showsAlert,
};
