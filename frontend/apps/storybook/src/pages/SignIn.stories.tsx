import type { Meta, StoryObj } from "@storybook/react-vite";
import { SignIn } from "web/ui/SignIn";
import { nothing, page, succeeds } from "./page";

const meta = {
  ...page,
  title: "Pages/SignIn",
  component: SignIn,
  args: {
    signIn: () => Promise.resolve({ ok: true, value: "signedIn" }),
    requestSignInLink: succeeds,
    signInMethods: () =>
      Promise.resolve({ ok: true, value: { signInLink: true } }),
    listProviders: () => Promise.resolve({ ok: true, value: ["google"] }),
    offer: { signInLink: true, providers: ["google"] },
    notice: null,
    appSignIn: null,
    onAccepted: nothing,
  },
} satisfies Meta<typeof SignIn>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page of a member's URL while no member is signed in. */
export const Default: Story = {};

export const ProviderFailed: Story = { args: { notice: "providerFailed" } };
