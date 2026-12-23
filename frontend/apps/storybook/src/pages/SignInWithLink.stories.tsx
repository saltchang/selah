import type { Meta, StoryObj } from "@storybook/react-vite";
import { SignInWithLink } from "web/ui/SignInWithLink";
import { nothing, page } from "./page";

const meta = {
  ...page,
  title: "Pages/SignInWithLink",
  component: SignInWithLink,
  args: {
    signInWithLink: () =>
      Promise.resolve({ ok: true, value: { next: "signedIn", app: null } }),
    token: "sample",
    onAccepted: nothing,
    onUnusable: nothing,
  },
} satisfies Meta<typeof SignInWithLink>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
