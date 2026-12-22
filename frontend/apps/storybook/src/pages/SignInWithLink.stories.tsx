import type { Meta, StoryObj } from "@storybook/react-vite";
import { SignInWithLink } from "web/ui/SignInWithLink";
import { nothing, page, succeeds } from "./page";

const meta = {
  ...page,
  title: "Pages/SignInWithLink",
  component: SignInWithLink,
  args: {
    signInWithLink: succeeds,
    token: "sample",
    onSignedIn: nothing,
    onUnusable: nothing,
  },
} satisfies Meta<typeof SignInWithLink>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
