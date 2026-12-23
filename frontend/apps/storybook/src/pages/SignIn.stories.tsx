import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen, userEvent } from "storybook/test";
import { SignIn, type SignInWithPasskeyAction } from "web/ui/SignIn";
import { fails, nothing, page, succeeds } from "./page";

const meta = {
  ...page,
  title: "Pages/SignIn",
  component: SignIn,
  args: {
    signIn: () => Promise.resolve({ ok: true, value: "signedIn" }),
    requestSignInLink: succeeds,
    signInWithPasskey: (): ReturnType<SignInWithPasskeyAction> => succeeds(),
    signInMethods: () =>
      Promise.resolve({ ok: true, value: { signInLink: true, passkey: true } }),
    listProviders: () => Promise.resolve({ ok: true, value: ["google"] }),
    offer: { signInLink: true, passkey: true, providers: ["google"] },
    notice: null,
    appSignIn: null,
    onAccepted: nothing,
  },
} satisfies Meta<typeof SignIn>;

export default meta;
type Story = StoryObj<typeof meta>;

const pressPasskey = async () =>
  userEvent.click(await screen.findByRole("button", { name: /passkey/u }));

/** The page of a member's URL while no member is signed in. */
export const Default: Story = {};

export const ProviderFailed: Story = { args: { notice: "providerFailed" } };

/** An administrator or editor whose only MFA is a passkey used another sign-in method. */
export const PasskeyRequired: Story = { args: { notice: "passkeyRequired" } };

/** The server offers no sign-in method besides the password. */
export const OnlyPassword: Story = {
  args: { offer: { signInLink: false, passkey: false, providers: [] } },
};

export const PasskeyFailed: Story = {
  args: { signInWithPasskey: fails },
  play: async () => {
    await pressPasskey();
    await screen.findByRole("alert");
  },
};

// The last story, because React shows no result of a later action on the page while this one is pending.
export const WaitingForPasskey: Story = {
  args: { signInWithPasskey: () => new Promise<never>(() => {}) },
  play: async () => {
    await pressPasskey();
    await screen.findByText(/正在等候|Waiting/u);
  },
};
